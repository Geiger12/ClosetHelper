// Colour helpers: sRGB -> Lab, a named palette, and naming a colour.

export const PALETTE = [
  // name, hex, sort order (light neutrals -> warm -> cool -> dark), neutral?
  ['White', '#F4F2EC', 1, true],
  ['Cream', '#EDE3CF', 2, true],
  ['Beige', '#D8C7A8', 3, true],
  ['Stone', '#C9B28A', 4, true],
  ['Camel', '#C19A6B', 5, true],
  ['Brown', '#6B4A33', 6, true],
  ['Yellow', '#E3C04D', 7, false],
  ['Orange', '#E07B39', 8, false],
  ['Rust', '#B5532F', 9, false],
  ['Red', '#C0392B', 10, false],
  ['Burgundy', '#7D2633', 11, false],
  ['Blush', '#E9C9B8', 12, false],
  ['Pink', '#E8A7B8', 13, false],
  ['Lavender', '#B8A7D3', 14, false],
  ['Purple', '#6B4C8A', 15, false],
  ['Sky blue', '#8DB6D8', 16, false],
  ['Blue', '#3E64A8', 17, false],
  ['Denim', '#4A6A8C', 18, true],
  ['Navy', '#24324F', 19, true],
  ['Teal', '#2E7C7C', 20, false],
  ['Green', '#3E7B4F', 21, false],
  ['Olive', '#6E6B3A', 22, false],
  ['Forest', '#2F4A35', 23, false],
  ['Grey', '#9C9AA0', 24, true],
  ['Charcoal', '#3B3A40', 25, true],
  ['Black', '#1E1D22', 26, true]
].map(([name, hex, order, neutral]) => ({ name, hex, order, neutral, lab: rgbToLab(...hexToRgb(hex)) }));

export const PALETTE_BY_NAME = Object.fromEntries(PALETTE.map((p) => [p.name, p]));

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function lin(c) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function f(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }

export function rgbToLab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b);
  const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const Y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function dist(a, b) {
  const dl = a[0] - b[0], da = a[1] - b[1], db = a[2] - b[2];
  return Math.sqrt(dl * dl + da * da + db * db);
}

export function nearestNamed(lab) {
  let best = PALETTE[0], bd = Infinity;
  for (const p of PALETTE) {
    // weight lightness a little less so dark navy vs black is decided by hue too
    const d = Math.sqrt(0.8 * (lab[0] - p.lab[0]) ** 2 + (lab[1] - p.lab[1]) ** 2 + (lab[2] - p.lab[2]) ** 2);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

// Simple k-means on Lab points. pts: Float32Array of [L,a,b,...], weights optional.
export function kmeans(pts, k, iters = 8) {
  const n = pts.length / 3;
  if (n === 0) return [];
  k = Math.min(k, n);
  const cent = [];
  for (let i = 0; i < k; i++) {
    const j = Math.floor(((i + 0.5) / k) * n) * 3;
    cent.push([pts[j], pts[j + 1], pts[j + 2]]);
  }
  const assign = new Int32Array(n);
  for (let it = 0; it < iters; it++) {
    const sum = cent.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const p = [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]];
      let bi = 0, bd = Infinity;
      for (let c = 0; c < k; c++) {
        const d = dist(p, cent[c]);
        if (d < bd) { bd = d; bi = c; }
      }
      assign[i] = bi;
      const s = sum[bi];
      s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3] += 1;
    }
    for (let c = 0; c < k; c++) if (sum[c][3]) cent[c] = [sum[c][0] / sum[c][3], sum[c][1] / sum[c][3], sum[c][2] / sum[c][3]];
  }
  const out = cent.map((c) => ({ lab: c, count: 0, spread: 0 }));
  for (let i = 0; i < n; i++) {
    const o = out[assign[i]];
    o.count += 1;
    o.spread += dist([pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]], o.lab);
  }
  out.forEach((o) => { o.spread = o.count ? o.spread / o.count : 0; });
  return out.filter((o) => o.count > 0).sort((a, b) => b.count - a.count);
}

// Name the main colour of a piece from its Lab pixel clusters.
export function nameColour(clusters) {
  if (!clusters.length) return { name: 'Grey', hex: '#9C9AA0', order: 24, neutral: true };
  const total = clusters.reduce((s, c) => s + c.count, 0);
  const main = nearestNamed(clusters[0].lab);
  let name = main.name;
  const second = clusters[1];
  if (second && second.count / total >= 0.3 && dist(second.lab, clusters[0].lab) > 30) {
    const s2 = nearestNamed(second.lab);
    if (s2.name !== main.name) name = main.name + ' & ' + s2.name.toLowerCase();
  }
  return { name, base: main.name, hex: main.hex, order: main.order, neutral: main.neutral };
}

export function hueDistance(a, b) {
  const ha = Math.atan2(a[2], a[1]), hb = Math.atan2(b[2], b[1]);
  let d = Math.abs(ha - hb);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return (d * 180) / Math.PI;
}
