// Photo pipeline: store the photo, cut the piece out from the floor,
// read its main colour, and guess its category. Runs as a background queue.
import { db, uid } from './db.js';
import { rgbToLab, kmeans, nameColour, PALETTE_BY_NAME } from './colour.js';
import { SECTION } from './catalog.js';

const WORK_MAX = 1400; // stored photo, kept until the piece is added (for re-cutting)
const CUT_MAX = 720; // cut-out kept in the closet
const THUMB_MAX = 240; // small picture for rails and grids
const MASK_MAX = 360; // size the floor detection runs at
export const CUT_LEVELS = [0.7, 0.85, 1, 1.2, 1.45]; // looser ... tighter

const listeners = new Set();
export const onQueueChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const notify = () => listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
const toBlob = (c, type, q) => new Promise((r) => c.toBlob(r, type, q));

function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const u = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => { URL.revokeObjectURL(u); resolve(im); };
    im.onerror = () => { URL.revokeObjectURL(u); reject(new Error('Could not read that photo')); };
    im.src = u;
  });
}

let webp = null;
async function cutType() {
  if (webp === null) {
    const b = await toBlob(makeCanvas(2, 2), 'image/webp', 0.85);
    webp = !!b && b.type === 'image/webp';
  }
  return webp ? ['image/webp', 0.86] : ['image/png', undefined];
}

// Draw a photo into a canvas no bigger than max on its long side.
function drawScaled(img, max) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const s = Math.min(1, max / Math.max(w, h));
  const c = makeCanvas(w * s, h * s);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

// ---------- mask helpers (binary Uint8Array, w*h) ----------
function dilate(m, w, h, r) {
  const t = new Uint8Array(m.length), o = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let k = -r; k <= r && !v; k++) { const xx = x + k; if (xx >= 0 && xx < w && m[y * w + xx]) v = 1; }
      t[y * w + x] = v;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let k = -r; k <= r && !v; k++) { const yy = y + k; if (yy >= 0 && yy < h && t[yy * w + x]) v = 1; }
      o[y * w + x] = v;
    }
  }
  return o;
}
function erode(m, w, h, r) {
  const inv = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) inv[i] = m[i] ? 0 : 1;
  const d = dilate(inv, w, h, r);
  for (let i = 0; i < m.length; i++) d[i] = d[i] ? 0 : 1;
  return d;
}

// Label connected regions where m[i] === val. Returns { labels, regions:[{area, touches, minx..}] }
function regions(m, w, h, val) {
  const labels = new Int32Array(m.length).fill(-1);
  const out = [];
  const stack = new Int32Array(m.length);
  for (let i = 0; i < m.length; i++) {
    if (m[i] !== val || labels[i] !== -1) continue;
    const id = out.length;
    const r = { area: 0, touches: false, minx: w, miny: h, maxx: 0, maxy: 0 };
    let sp = 0;
    stack[sp++] = i;
    labels[i] = id;
    while (sp) {
      const p = stack[--sp];
      const x = p % w, y = (p / w) | 0;
      r.area++;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) r.touches = true;
      if (x < r.minx) r.minx = x; if (x > r.maxx) r.maxx = x;
      if (y < r.miny) r.miny = y; if (y > r.maxy) r.maxy = y;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of nb) {
        if (q >= 0 && m[q] === val && labels[q] === -1) { labels[q] = id; stack[sp++] = q; }
      }
    }
    out.push(r);
  }
  return { labels, regions: out };
}

// Find the piece: everything that does not look like the floor colours at the photo's edges.
export function findPiece(src, level = 2) {
  const W = src.width, H = src.height;
  const s = Math.min(1, MASK_MAX / Math.max(W, H));
  const w = Math.max(8, Math.round(W * s)), h = Math.max(8, Math.round(H * s));
  const small = makeCanvas(w, h);
  const sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(src, 0, 0, w, h);
  const px = sctx.getImageData(0, 0, w, h).data;

  // Lab per pixel, then a light 3x3 blur so floor texture (wood grain, tiles) matters less.
  const lab = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const L = rgbToLab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
    lab[i * 3] = L[0]; lab[i * 3 + 1] = L[1]; lab[i * 3 + 2] = L[2];
  }
  const sm = new Float32Array(lab.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let a = 0, b = 0, c = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; if (xx < 0 || xx >= w) continue;
          const j = (yy * w + xx) * 3; a += lab[j]; b += lab[j + 1]; c += lab[j + 2]; n++;
        }
      }
      const j = (y * w + x) * 3; sm[j] = a / n; sm[j + 1] = b / n; sm[j + 2] = c / n;
    }
  }

  // Floor colours: cluster the pixels in a band around the edge.
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.05));
  const border = [];
  const step = Math.max(1, Math.floor((2 * band * (w + h)) / 5000));
  let k = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= band && x < w - band && y >= band && y < h - band) continue;
      if ((k++ % step) !== 0) continue;
      const j = (y * w + x) * 3;
      border.push(sm[j], sm[j + 1], sm[j + 2]);
    }
  }
  const total = border.length / 3;
  const floor = kmeans(new Float32Array(border), 5, 10).filter((c) => c.count >= total * 0.08);
  const factor = CUT_LEVELS[Math.max(0, Math.min(4, level))];
  // Distance of every pixel from the nearest floor colour.
  const dmap = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const L = sm[i * 3], A = sm[i * 3 + 1], B = sm[i * 3 + 2];
    let near = Infinity;
    for (let c = 0; c < floor.length; c++) {
      const f = floor[c].lab;
      const d = Math.sqrt(0.6 * (L - f[0]) ** 2 + (A - f[1]) ** 2 + (B - f[2]) ** 2);
      if (d < near) near = d;
    }
    dmap[i] = near;
  }
  // Split floor from piece where the distances naturally divide (Otsu's method),
  // kept within sensible bounds so a busy floor or a low-contrast piece still works.
  const BINS = 160, MAXD = 80;
  const hist = new Float64Array(BINS);
  for (let i = 0; i < dmap.length; i++) hist[Math.min(BINS - 1, Math.floor((dmap[i] / MAXD) * BINS))]++;
  let sumAll = 0, total2 = dmap.length;
  for (let b = 0; b < BINS; b++) sumAll += b * hist[b];
  let wB = 0, sumB = 0, bestVar = -1, bestBin = 0;
  for (let b = 0; b < BINS; b++) {
    wB += hist[b]; if (!wB) continue;
    const wF = total2 - wB; if (!wF) break;
    sumB += b * hist[b];
    const mB = sumB / wB, mF = (sumAll - sumB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > bestVar) { bestVar = v; bestBin = b; }
  }
  const otsu = ((bestBin + 0.5) / BINS) * MAXD;
  const spread = floor.length ? floor.reduce((s, c) => s + c.spread * c.count, 0) / floor.reduce((s, c) => s + c.count, 0) : 6;
  const lo = Math.max(5, spread * 1.3), hi = Math.max(lo + 2, spread * 2.4 + 6);
  const thr = Math.min(hi, Math.max(lo, otsu)) * factor;
  let m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) m[i] = dmap[i] > thr ? 1 : 0;

  // Clean up: close small gaps, drop specks, fill small holes, keep the main piece(s).
  m = erode(dilate(m, w, h, 2), w, h, 2);
  m = dilate(erode(m, w, h, 1), w, h, 1);
  const bg = regions(m, w, h, 0);
  bg.regions.forEach((r, id) => {
    if (!r.touches && r.area < w * h * 0.015) {
      for (let i = 0; i < m.length; i++) if (bg.labels[i] === id) m[i] = 1;
    }
  });
  const fg = regions(m, w, h, 1);
  const largest = fg.regions.reduce((a, r) => Math.max(a, r.area), 0);
  const keep = new Set();
  fg.regions.forEach((r, id) => { if (r.area >= largest * 0.12 && r.area >= w * h * 0.004) keep.add(id); });
  let minx = w, miny = h, maxx = 0, maxy = 0, area = 0;
  for (let i = 0; i < m.length; i++) {
    if (m[i] && keep.has(fg.labels[i])) {
      const x = i % w, y = (i / w) | 0;
      area++;
      if (x < minx) minx = x; if (x > maxx) maxx = x;
      if (y < miny) miny = y; if (y > maxy) maxy = y;
    } else m[i] = 0;
  }
  m = erode(m, w, h, 1);
  const ratio = area / (w * h);
  const ok = floor.length > 0 && ratio > 0.03 && ratio < 0.92 && maxx > minx && maxy > miny;

  // Gap between legs near the bottom: a strong hint for trousers and jeans.
  let gapRows = 0, rows = 0;
  if (ok) {
    const bw = maxx - minx + 1;
    for (let y = Math.round(maxy - (maxy - miny) * 0.25); y <= maxy; y++) {
      rows++;
      const cx = Math.round(minx + bw / 2);
      const half = Math.max(1, Math.round(bw * 0.04));
      let centreEmpty = true;
      for (let x = cx - half; x <= cx + half; x++) if (m[y * w + x]) { centreEmpty = false; break; }
      let left = false, right = false;
      for (let x = minx; x < cx - half; x++) if (m[y * w + x]) { left = true; break; }
      for (let x = cx + half + 1; x <= maxx; x++) if (m[y * w + x]) { right = true; break; }
      if (centreEmpty && left && right) gapRows++;
    }
  }
  return {
    ok, mask: m, w, h, scale: W / w,
    box: { x: minx, y: miny, w: maxx - minx + 1, h: maxy - miny + 1 },
    pieces: keep.size, legGap: rows > 0 && gapRows / rows > 0.6
  };
}

// Apply the mask to the full-size photo and crop to the piece.
function applyMask(src, seg) {
  const W = src.width, H = src.height;
  const mc = makeCanvas(seg.w, seg.h);
  const mctx = mc.getContext('2d');
  const id = mctx.createImageData(seg.w, seg.h);
  for (let i = 0; i < seg.mask.length; i++) { id.data[i * 4 + 3] = seg.mask[i] ? 255 : 0; }
  mctx.putImageData(id, 0, 0);
  const full = makeCanvas(W, H);
  const fctx = full.getContext('2d');
  fctx.drawImage(src, 0, 0);
  fctx.globalCompositeOperation = 'destination-in';
  fctx.imageSmoothingEnabled = true;
  fctx.imageSmoothingQuality = 'high';
  fctx.drawImage(mc, 0, 0, W, H);
  const pad = Math.round(Math.max(seg.box.w, seg.box.h) * seg.scale * 0.03);
  const x = Math.max(0, Math.round(seg.box.x * seg.scale) - pad);
  const y = Math.max(0, Math.round(seg.box.y * seg.scale) - pad);
  const cw = Math.min(W - x, Math.round(seg.box.w * seg.scale) + pad * 2);
  const ch = Math.min(H - y, Math.round(seg.box.h * seg.scale) + pad * 2);
  const crop = makeCanvas(cw, ch);
  crop.getContext('2d').drawImage(full, x, y, cw, ch, 0, 0, cw, ch);
  return crop;
}

function readColour(c) {
  const s = Math.min(1, 120 / Math.max(c.width, c.height));
  const t = makeCanvas(c.width * s, c.height * s);
  const ctx = t.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(c, 0, 0, t.width, t.height);
  const d = ctx.getImageData(0, 0, t.width, t.height).data;
  const pts = [];
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 200) pts.push(...rgbToLab(d[i], d[i + 1], d[i + 2]));
  }
  const clusters = kmeans(new Float32Array(pts), 3, 10);
  const named = nameColour(clusters);
  return { ...named, lab: clusters[0] ? clusters[0].lab.map((v) => Math.round(v * 10) / 10) : [60, 0, 0] };
}

function guessSection(seg, aspect, colour) {
  if (seg.pieces >= 2 && aspect < 1) return { section: 'shoes', needsLook: false };
  if (aspect < 0.62) return { section: 'shoes', needsLook: true, question: 'Shoes or accessory?', options: ['shoes', 'extras'] };
  if (seg.legGap && aspect > 1.3) {
    const denimish = ['Denim', 'Blue', 'Sky blue', 'Navy'].includes(colour.base);
    return denimish
      ? { section: 'denim', needsLook: true, question: 'Jeans or trousers?', options: ['denim', 'trousers'] }
      : { section: 'trousers', needsLook: false };
  }
  if (aspect >= 1.35) return { section: 'coats', needsLook: true, question: 'Coat or dress?', options: ['coats', 'dresses'] };
  return { section: 'tops', needsLook: true, question: 'What kind of top?', options: ['tops', 'tees', 'knits', 'coats'] };
}

async function saveCut(id, canvas) {
  const [type, q] = await cutType();
  const s = Math.min(1, CUT_MAX / Math.max(canvas.width, canvas.height));
  const big = s < 1 ? (() => { const c = makeCanvas(canvas.width * s, canvas.height * s); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height); return c; })() : canvas;
  const ts = Math.min(1, THUMB_MAX / Math.max(canvas.width, canvas.height));
  const th = makeCanvas(canvas.width * ts, canvas.height * ts);
  const tctx = th.getContext('2d');
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(canvas, 0, 0, th.width, th.height);
  const [cut, thumb] = await Promise.all([toBlob(big, type, q), toBlob(th, type, q)]);
  await db.putImage('c-' + id, cut);
  await db.putImage('t-' + id, thumb);
  return { cutoutId: 'c-' + id, thumbId: 't-' + id };
}

// Turn one photo into a ready draft.
async function processDraft(d, level = 2, keepWhole = false) {
  const blob = await db.getImage(d.originalId);
  if (!blob) throw new Error('Photo missing');
  const img = await loadImage(blob);
  const src = drawScaled(img, WORK_MAX);
  let seg = keepWhole ? { ok: false } : findPiece(src, level);
  const cutOk = !!seg.ok;
  const out = cutOk ? applyMask(src, seg) : src;
  const aspect = out.height / out.width;
  const colour = readColour(out);
  if (!cutOk) seg = { pieces: 1, legGap: false };
  const g = guessSection(seg, aspect, colour);
  const ids = await saveCut(d.id, out);
  const noun = SECTION[g.section].noun;
  return {
    ...d, ...ids, ...g, status: 'ready', level, keepWhole, cutOk, aspect,
    colour, name: d.nameEdited ? d.name : colour.name + ' ' + noun
  };
}

let running = false;
async function run() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const drafts = await db.all('drafts');
      const next = drafts.filter((d) => d.status === 'processing').sort((a, b) => a.createdAt - b.createdAt)[0];
      if (!next) break;
      try {
        await db.put('drafts', await processDraft(next));
      } catch (e) {
        console.error(e);
        await db.put('drafts', { ...next, status: 'failed', error: String(e.message || e) });
      }
      notify();
      await new Promise((r) => setTimeout(r, 30)); // let the screen breathe between photos
    }
  } finally {
    running = false;
  }
}

// Add photos (Files or Blobs) to the queue. Returns the number queued.
export async function enqueue(files) {
  let n = 0;
  for (const f of files) {
    try {
      const img = await loadImage(f);
      const c = drawScaled(img, WORK_MAX);
      const jpg = await toBlob(c, 'image/jpeg', 0.88);
      const id = uid('d');
      await db.putImage('o-' + id, jpg);
      await db.put('drafts', { id, originalId: 'o-' + id, status: 'processing', createdAt: Date.now() + n });
      n++;
      notify();
    } catch (e) {
      console.error(e);
    }
  }
  run();
  return n;
}

export function resume() { run(); }

export async function recut(id, level, keepWhole = false) {
  const d = await db.get('drafts', id);
  if (!d) return;
  await db.put('drafts', await processDraft(d, level, keepWhole));
  notify();
}

export async function updateDraft(id, patch) {
  const d = await db.get('drafts', id);
  if (!d) return;
  await db.put('drafts', { ...d, ...patch });
  notify();
}

export async function discardDraft(id) {
  const d = await db.get('drafts', id);
  if (!d) return;
  await db.delMany('images', [d.originalId, d.cutoutId, d.thumbId]);
  await db.del('drafts', id);
  notify();
}

// Move ready drafts into the closet.
export async function addToCloset(ids) {
  const now = Date.now();
  const items = [];
  for (const id of ids) {
    const d = await db.get('drafts', id);
    if (!d || d.status !== 'ready') continue;
    const pal = PALETTE_BY_NAME[d.colour.base] || {};
    items.push({
      id: 'i' + d.id.slice(1), name: d.name, section: d.section,
      colour: d.colour.name, colourBase: d.colour.base, colourHex: d.colour.hex, order: pal.order || 24, neutral: !!pal.neutral, lab: d.colour.lab,
      fabric: '', seasons: [], notes: '', worn: 0, lastWorn: null, addedAt: now,
      out: null, outSince: null, cutoutId: d.cutoutId, thumbId: d.thumbId, aspect: d.aspect
    });
  }
  await db.putMany('items', items);
  await db.delMany('images', ids.map((id) => 'o-' + id));
  await db.delMany('drafts', ids);
  notify();
  return items.length;
}
