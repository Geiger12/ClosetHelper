import { db } from './db.js';
import { hydrate, forget } from './images.js';
import { SECTIONS, SECTION, OUT_REASONS, SEASONS, OCCASIONS } from './catalog.js';
import { PALETTE, PALETTE_BY_NAME } from './colour.js';
import { enqueue, onQueueChange, resume, recut, updateDraft, discardDraft, addToCloset, CUT_LEVELS } from './pipeline.js';
import { suggest } from './outfit.js';
import { getWeather, resetLocation, fmtTemp } from './weather.js';
import { exportBackup, importBackup, deliver } from './backup.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = 86400000;
const todayKey = () => new Date().toDateString();
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const ago = (t) => {
  if (!t) return 'Never';
  const d = Math.floor((startOfToday() - new Date(t).setHours(0, 0, 0, 0)) / DAY);
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 7) return d + ' days ago';
  if (d < 60) return Math.round(d / 7) + ' weeks ago';
  return Math.round(d / 30) + ' months ago';
};
const strHash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

const ICON = {
  gear: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"></path></svg>',
  close: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"></path></svg>',
  plus: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"></path></svg>',
  camera: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"></path><circle cx="12" cy="13" r="3.5"></circle></svg>',
  library: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"></rect><path d="M3 15l5-5 4 4 3-3 6 6"></path></svg>',
  back: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"></path></svg>',
  sort: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"></path></svg>',
  search: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6"></circle><path d="M20 20l-4.5-4.5"></path></svg>',
  check: '<svg aria-hidden="true" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"></path></svg>',
  cloud: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M7 17a4 4 0 0 1 .5-8A5 5 0 0 1 17 10a3.5 3.5 0 0 1 0 7H7z"></path></svg>',
  shuffle: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"></path></svg>',
  hanger: '<svg aria-hidden="true" width="44" height="22" viewBox="0 0 60 30"><path d="M30 3 a4 4 0 1 1 3 6 L30 11" fill="none" stroke="#5E5B66" stroke-width="2.2" stroke-linecap="round"></path><path d="M30 11 L5 24 H55 Z" fill="none" stroke="#5E5B66" stroke-width="2.2" stroke-linejoin="round"></path></svg>'
};

const S = {
  view: 'today', items: [], drafts: [], settings: { unit: 'C' },
  weather: null, weatherState: 'idle', weatherErr: '', hasLocation: false, occasion: 'Casual', look: null,
  closetView: 'wardrobe', cat: 'all', status: 'any', sort: 'colour', q: '',
  sheet: null, open: null, editing: false, reviewTab: 'all', recutId: null, recutBusy: false
};
const byId = (id) => S.items.find((i) => i.id === id);

// ---------------------------------------------------------------- data
async function loadItems() { S.items = await db.all('items'); }
async function loadDrafts() { S.drafts = (await db.all('drafts')).sort((a, b) => a.createdAt - b.createdAt); }
async function saveItem(it) {
  await db.put('items', it);
  const i = S.items.findIndex((x) => x.id === it.id);
  if (i >= 0) S.items[i] = it; else S.items.push(it);
}
async function saveSettings() { await db.setMeta('settings', S.settings); }

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}

// ---------------------------------------------------------------- today's look
function lookPieces(rec) {
  const pieces = {};
  for (const [role, id] of Object.entries(rec.ids || {})) { const it = byId(id); if (it) pieces[role] = it; }
  return pieces;
}

async function ensureLook(mode = 'keep') {
  const saved = await db.getMeta('look');
  const hasWeather = S.weather && S.weather.tempC != null;
  const stillValid = saved && saved.date === todayKey() && saved.occasion === S.occasion &&
    Object.values(saved.ids || {}).every((id) => { const it = byId(id); return it && (!it.out || saved.worn); }) &&
    (saved.worn || saved.hadWeather || !hasWeather);
  if (mode === 'keep' && stillValid) { S.look = { ...saved, pieces: lookPieces(saved) }; return; }
  const seed = mode === 'another' && saved ? (saved.seed || 1) + 7919 : strHash(todayKey() + S.occasion);
  const r = suggest(S.items, {
    tempC: hasWeather ? S.weather.tempC : null, tempLabel: hasWeather ? fmtTemp(S.weather.tempC, S.settings.unit) : '',
    occasion: S.occasion, now: Date.now()
  }, seed);
  if (r.missing) { S.look = { missing: r.missing }; return; }
  const ids = {};
  for (const [role, it] of Object.entries(r.pieces)) if (it) ids[role] = it.id;
  const rec = { date: todayKey(), occasion: S.occasion, seed, ids, score: r.score, reasons: r.reasons, worn: false, hadWeather: !!hasWeather };
  await db.setMeta('look', rec);
  S.look = { ...rec, pieces: lookPieces(rec) };
}

function collageLayout(p) {
  const L = [];
  const put = (it, l, t, w, h) => { if (it) L.push({ it, style: `left:${l}%;top:${t}%;width:${w}%;height:${h}%` }); };
  const upper = p.mid || p.top;
  if (p.dress) {
    if (p.outer) { put(p.dress, 4, 3, 40, 94); put(p.outer, 46, 3, 34, 58); put(p.shoes, 50, 64, 40, 32); }
    else { put(p.dress, 10, 3, 44, 94); put(p.shoes, 56, 60, 38, 34); }
  } else if (p.outer) {
    put(p.outer, 2, 4, 33, 90); put(upper, 35, 3, 33, 50); put(p.bottom, 68, 4, 30, 92); put(p.shoes, 37, 58, 30, 36);
  } else {
    put(upper, 4, 4, 46, 56); put(p.bottom, 54, 4, 40, 92); put(p.shoes, 8, 64, 40, 32);
  }
  return L;
}

function weatherChip() {
  if (S.weatherState === 'loading') return `<span class="chip">${ICON.cloud}Getting the weather…</span>`;
  if (S.weather) {
    const w = S.weather, u = S.settings.unit;
    return `<button class="chip" data-act="weather" aria-label="Refresh the weather">${ICON.cloud}${fmtTemp(w.tempC, u)} · ${esc(w.label)}<span class="n">H ${fmtTemp(w.maxC, u)} L ${fmtTemp(w.minC, u)}</span></button>`;
  }
  if (S.weatherState === 'error') return `<button class="chip" data-act="weather">${ICON.cloud}${esc(S.weatherErr)} · Try again</button>`;
  return `<button class="chip" data-act="weather">${ICON.cloud}Add local weather</button>`;
}

function viewToday() {
  const d = new Date();
  const head = `<div class="top"><div><p class="eyebrow">${esc(d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}</p>
    <h1>Today's look</h1></div><button class="icon-btn" data-act="settings" aria-label="Settings">${ICON.gear}</button></div>`;
  const chips = `<div class="row wrap">${weatherChip()}</div>
    <div class="seg" role="group" aria-label="Occasion">${OCCASIONS.map((o) => `<button data-act="occasion" data-v="${o}" aria-pressed="${S.occasion === o}">${o}</button>`).join('')}</div>`;
  if (!S.items.length) {
    return `<div class="stack">${head}<div class="card empty"><h2>Your closet is empty</h2>
      <p>Lay each piece flat on the floor in good daylight and snap it. The app cuts it out and files it in your closet. Then outfits start appearing here.</p>
      <a class="btn primary" href="#add">${ICON.camera}Add your first pieces</a></div></div>`;
  }
  const t0 = startOfToday();
  const stale = S.items.filter((i) => i.out === 'Worn today' && i.outSince && i.outSince < t0);
  const banner = stale.length ? `<div class="banner">${stale.length} ${stale.length === 1 ? 'piece is' : 'pieces are'} still out from an earlier day<button class="btn sm" data-act="put-back-stale">Put back</button></div>` : '';
  let look = '';
  const L = S.look;
  if (!L) look = `<div class="card empty"><div class="spinner" style="margin:0 auto"></div></div>`;
  else if (L.missing) {
    look = `<div class="card empty"><h2>Almost there</h2><p>To put an outfit together I need ${esc(L.missing.join(' and '))} in your closet (not out).</p>
      <a class="btn primary" href="#add">${ICON.camera}Add pieces</a></div>`;
  } else {
    const p = L.pieces;
    const all = ['outer', 'mid', 'top', 'dress', 'bottom', 'shoes'].map((r) => p[r]).filter(Boolean);
    look = `<section class="card stack" aria-label="Suggested outfit" style="gap:12px">
      <div class="collage" role="img" aria-label="Outfit: ${esc(all.map((i) => i.name).join(', '))}">
        ${collageLayout(p).map((x) => `<button data-act="open" data-id="${x.it.id}" style="${x.style}" aria-label="${esc(x.it.name)}"><img data-img="${x.it.cutoutId}" data-eager alt=""></button>`).join('')}
      </div>
      <div class="piece-names">${all.map((i) => `<button data-act="open" data-id="${i.id}">${esc(i.name)}</button>`).join('')}</div>
      <div class="row" style="gap:12px"><div class="score">${L.score}</div><div><b style="font-size:14px">Style score</b>
        <p class="reasons">${esc(L.reasons.join(' · ') || 'A balanced mix from your closet')}</p></div></div>
      <div class="row">
        ${L.worn ? `<button class="btn soft" style="flex:1" disabled>Wearing it</button>` : `<button class="btn dark" style="flex:1" data-act="wear">Wear this</button>`}
        <button class="btn" style="flex:1" data-act="another">${ICON.shuffle}Another look</button>
      </div>
      ${L.worn ? `<p class="small" style="margin:0;color:var(--accent-ink);font-weight:600">${all.length} pieces marked as out of your closet today</p>` : ''}
    </section>`;
  }
  const quiet = S.items.filter((i) => !i.out && (i.lastWorn ? Date.now() - i.lastWorn > 30 * DAY : Date.now() - i.addedAt > 14 * DAY))
    .sort((a, b) => (a.lastWorn || a.addedAt) - (b.lastWorn || b.addedAt)).slice(0, 12);
  const rediscover = quiet.length ? `<div class="stack" style="gap:10px"><h2>Not worn in a while</h2><div class="mini-row">${quiet.map((i) =>
    `<button class="mini" data-act="open" data-id="${i.id}"><span class="box"><img data-img="${i.thumbId}" alt=""></span>${esc(i.name)}</button>`).join('')}</div></div>` : '';
  return `<div class="stack">${head}${chips}${banner}${look}${rediscover}</div>`;
}

// ---------------------------------------------------------------- closet
const sortFns = {
  colour: (a, b) => (a.order || 99) - (b.order || 99) || a.name.localeCompare(b.name),
  worn: (a, b) => (b.worn || 0) - (a.worn || 0) || a.name.localeCompare(b.name),
  newest: (a, b) => b.addedAt - a.addedAt
};
const SORT_NAME = { colour: 'Colour', worn: 'Most worn', newest: 'Newest' };

function hangerHTML(it, sec) {
  const out = it.out ? ' is-out' : '';
  return `<button class="hanger${out}${S.open === it.id ? ' viewing' : ''}" data-act="open" data-id="${it.id}" aria-label="${esc(it.name)}${it.out ? ', out: ' + esc(it.out) : ''}">
    <img data-img="${it.thumbId}" alt="" style="height:${sec.hang}px">${ICON.hanger}${it.out ? '<span class="tag-out">Out</span>' : ''}</button>`;
}

function wardrobeHTML() {
  return `<div class="wardrobe">${SECTIONS.map((sec) => {
    const list = S.items.filter((i) => i.section === sec.key).sort(sortFns.colour);
    if (!list.length) return '';
    let body = '';
    if (sec.kind === 'rail') body = `<div class="hscroll" data-scroll="${sec.key}"><div class="rail">${list.map((it) => hangerHTML(it, sec)).join('')}</div></div>`;
    else if (sec.kind === 'shelf') {
      const piles = [];
      for (let k = 0; k < list.length; k += 4) piles.push(list.slice(k, k + 4));
      body = `<div class="hscroll" data-scroll="${sec.key}"><div class="shelf">${piles.map((pile) => `<div class="pile">${pile.map((it) =>
        `<button class="fold${it.out ? ' is-out' : ''}${S.open === it.id ? ' viewing' : ''}" data-act="open" data-id="${it.id}" aria-label="${esc(it.name)}${it.out ? ', out: ' + esc(it.out) : ''}"><img data-img="${it.thumbId}" alt=""></button>`).join('')}</div>`).join('')}</div></div>`;
    } else {
      body = `<div class="hscroll" data-scroll="${sec.key}"><div class="rack">${list.map((it) =>
        `<button class="shoe${it.out ? ' is-out' : ''}${S.open === it.id ? ' viewing' : ''}" data-act="open" data-id="${it.id}" aria-label="${esc(it.name)}${it.out ? ', out: ' + esc(it.out) : ''}"><img data-img="${it.thumbId}" alt="">${it.out ? '<span class="tag-out">Out</span>' : ''}</button>`).join('')}</div></div>`;
    }
    return `<section class="compartment" id="sec-${sec.key}" aria-label="${esc(sec.label)}"><header><h3>${esc(sec.label)} <span>· ${list.length}</span></h3>
      <button class="see-all" data-act="see-all" data-sec="${sec.key}">See all</button></header>${body}</section>`;
  }).join('')}</div>`;
}

function gridList() {
  const q = S.q.trim().toLowerCase();
  const t90 = Date.now() - 90 * DAY;
  return S.items.filter((i) => (S.cat === 'all' || i.section === S.cat) &&
    (S.status === 'any' || (S.status === 'out' ? !!i.out : (i.lastWorn || i.addedAt) < t90)) &&
    (!q || [i.name, i.colour, i.fabric, SECTION[i.section]?.label, (i.seasons || []).join(' '), i.notes].join(' ').toLowerCase().includes(q))
  ).sort(sortFns[S.sort]);
}

function gridResultsHTML() {
  const list = gridList();
  return `<p class="small muted" style="margin:0 0 10px">Showing ${list.length} of ${S.items.length}</p>
    ${list.length ? `<div class="grid">${list.map((it) => `<button class="tile${it.out ? ' is-out' : ''}" data-act="open" data-id="${it.id}" aria-label="${esc(it.name)}${it.out ? ', out' : ''}">
      <span class="box"><img data-img="${it.thumbId}" alt=""></span><span class="name">${esc(it.name)}</span>${it.out ? '<span class="tag-out">Out</span>' : ''}</button>`).join('')}</div>`
    : `<p class="muted" style="text-align:center;margin:28px 0;font-size:14px">No pieces match. Try another word or filter.</p>`}`;
}

function viewCloset() {
  const n = S.items.length, outN = S.items.filter((i) => i.out).length;
  const head = `<div class="top"><div><p class="eyebrow">${n} ${n === 1 ? 'piece' : 'pieces'} · ${outN} out</p><h1>Closet</h1></div>
    <div class="row"><button class="icon-btn" data-act="settings" aria-label="Settings">${ICON.gear}</button><a class="icon-btn accent" href="#add" aria-label="Add pieces">${ICON.plus}</a></div></div>`;
  if (!n) {
    return `<div class="stack">${head}<div class="card empty"><h2>Nothing here yet</h2><p>Snap your clothes one at a time, or pick a batch of photos you already took. Each piece lands on the right rail, shelf or rack.</p>
      <a class="btn primary" href="#add">${ICON.camera}Start adding</a></div></div>`;
  }
  const seg = `<div class="seg" role="group" aria-label="Closet view"><button data-act="closet-view" data-v="wardrobe" aria-pressed="${S.closetView === 'wardrobe'}">Wardrobe</button>
    <button data-act="closet-view" data-v="grid" aria-pressed="${S.closetView === 'grid'}">Grid</button></div>`;
  if (S.closetView === 'wardrobe') {
    const present = SECTIONS.filter((s) => S.items.some((i) => i.section === s.key));
    const jump = `<nav class="scroll-x" aria-label="Jump to section">${present.map((s) =>
      `<button class="chip" data-act="jump" data-sec="${s.key}">${esc(s.short)}<span class="n">${S.items.filter((i) => i.section === s.key).length}</span></button>`).join('')}</nav>`;
    return `<div class="stack">${head}${seg}${jump}${wardrobeHTML()}</div>`;
  }
  const t90 = Date.now() - 90 * DAY;
  const present = SECTIONS.filter((s) => S.items.some((i) => i.section === s.key));
  const filters = `<label class="search">${ICON.search}<span class="sr">Search your closet</span>
      <input type="search" id="q" value="${esc(S.q)}" placeholder="Search ${n} pieces: colour, fabric, type" autocomplete="off"></label>
    <div class="scroll-x">${[{ key: 'all', short: 'All' }, ...present].map((s) => `<button class="chip" data-act="cat" data-v="${s.key}" aria-pressed="${S.cat === s.key}">${esc(s.short)}</button>`).join('')}</div>
    <div class="scroll-x">
      <button class="chip warm" data-act="status" data-v="out" aria-pressed="${S.status === 'out'}">Out · ${outN}</button>
      <button class="chip warm" data-act="status" data-v="old" aria-pressed="${S.status === 'old'}">Not worn in 90 days · ${S.items.filter((i) => (i.lastWorn || i.addedAt) < t90).length}</button>
      <button class="chip dashed" data-act="sort">${ICON.sort}Sort: ${SORT_NAME[S.sort]}</button>
    </div>`;
  return `<div class="stack">${head}${seg}${filters}<div id="grid-results">${gridResultsHTML()}</div></div>`;
}

// ---------------------------------------------------------------- item sheet
function itemSheet(it) {
  const sec = SECTION[it.section] || SECTIONS[0];
  if (S.editing) {
    return `<div class="grip"></div><div class="top"><h2>Edit details</h2><button class="icon-btn" data-act="close-sheet" aria-label="Close">${ICON.close}</button></div>
      <div class="photo"><img data-img="${it.cutoutId}" data-eager alt=""></div>
      <div class="form">
        <label>Name<input id="f-name" value="${esc(it.name)}" maxlength="80"></label>
        <label>Where it lives<select id="f-section">${SECTIONS.map((s) => `<option value="${s.key}"${s.key === it.section ? ' selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label>
        <label>Colour<select id="f-colour">${PALETTE.map((p) => `<option${p.name === it.colourBase ? ' selected' : ''}>${p.name}</option>`).join('')}</select></label>
        <label>Fabric<input id="f-fabric" value="${esc(it.fabric)}" placeholder="Wool, cotton, denim…" maxlength="60"></label>
        <div><p class="small muted" style="margin:0 0 6px;font-weight:600">Seasons</p><div class="row wrap">${SEASONS.map((s) =>
          `<button class="chip" data-act="toggle-season" data-v="${s}" aria-pressed="${(it.seasons || []).includes(s)}">${s}</button>`).join('')}</div></div>
        <label>Notes<textarea id="f-notes" maxlength="400" placeholder="Fit, where you bought it, what it goes with">${esc(it.notes)}</textarea></label>
        <div class="row"><button class="btn" style="flex:1" data-act="cancel-edit">Cancel</button><button class="btn dark" style="flex:1" data-act="save-edit">Save</button></div>
        <button class="btn block danger" data-act="delete-item">Delete this piece</button>
      </div>`;
  }
  const facts = [
    ['Category', sec.label], ['Colour', it.colour], ['Fabric', it.fabric || '—'], ['Season', (it.seasons || []).join(', ') || 'Any']
  ];
  const outControls = it.out
    ? `<p class="small muted" style="margin:16px 0 8px">Where is it now?</p>
       <div class="row wrap">${OUT_REASONS.map((r) => `<button class="chip" data-act="set-out" data-v="${r}" aria-pressed="${it.out === r}">${r}</button>`).join('')}</div>
       <button class="btn primary block" style="margin-top:12px" data-act="put-back">Put it back in the closet</button>`
    : `<div class="row" style="margin-top:16px"><button class="btn dark" style="flex:1" data-act="set-out" data-v="Worn today">Wear it today</button>
       <button class="btn" style="flex:1" data-act="set-out" data-v="In the laundry">Take it out</button></div>`;
  return `<div class="grip"></div>
    <div class="top" style="align-items:center"><span class="pill${it.out ? ' out' : ''}">${it.out ? 'Out · ' + esc(it.out) : 'In the closet'}</span>
      <button class="icon-btn" data-act="close-sheet" aria-label="Close">${ICON.close}</button></div>
    <div class="photo"><img data-img="${it.cutoutId}" data-eager alt="Photo of the ${esc(it.name.toLowerCase())}"></div>
    <h2 style="font-size:22px;margin-top:14px">${esc(it.name)}</h2>
    <p class="small muted" style="margin:2px 0 0">Added ${esc(ago(it.addedAt).toLowerCase())} from a photo</p>
    <div class="facts">${facts.map(([k, v]) => `<div class="fact"><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>
    ${it.notes ? `<p class="small" style="margin:10px 0 0;line-height:1.45">${esc(it.notes)}</p>` : ''}
    <div class="stats"><div><span>Worn</span><b>${it.worn || 0}×</b></div><div><span>Last worn</span><b>${esc(ago(it.lastWorn))}</b></div><div><span>Added</span><b>${esc(ago(it.addedAt))}</b></div></div>
    ${outControls}
    <button class="btn block sm" style="margin-top:10px;border-color:var(--line)" data-act="edit">Edit details</button>`;
}

// ---------------------------------------------------------------- settings sheet
async function settingsSheet() {
  let used = '', persisted = null;
  try {
    if (navigator.storage?.estimate) { const e = await navigator.storage.estimate(); used = (e.usage / 1048576).toFixed(1) + ' MB used'; }
    if (navigator.storage?.persisted) persisted = await navigator.storage.persisted();
  } catch (e) { /* not available */ }
  return `<div class="grip"></div><div class="top" style="align-items:center"><h2>Settings</h2><button class="icon-btn" data-act="close-sheet" aria-label="Close">${ICON.close}</button></div>
    <div style="margin-top:8px">
      <div class="list-row"><span>Temperature</span><div class="seg" style="width:140px"><button data-act="unit" data-v="C" aria-pressed="${S.settings.unit === 'C'}">°C</button><button data-act="unit" data-v="F" aria-pressed="${S.settings.unit === 'F'}">°F</button></div></div>
      <div class="list-row"><span>Weather location</span><button class="btn sm" data-act="relocate">Use where I am now</button></div>
      <div class="list-row"><span>${S.items.length} pieces${used ? ' · ' + used : ''}<br><span class="small muted">${persisted === true ? 'Protected from automatic clean-up' : persisted === false ? 'The phone may clear this if storage runs low' : ''}</span></span>
        ${persisted === false ? '<button class="btn sm" data-act="persist">Protect</button>' : ''}</div>
      <div class="list-row" style="flex-direction:column;align-items:stretch"><span><b>Backup</b><br><span class="small muted">Everything lives on this phone. Save a backup to Files or iCloud Drive now and then.</span></span>
        <div class="row"><button class="btn sm dark" style="flex:1" data-act="export">Save a backup</button><button class="btn sm" style="flex:1" data-act="import">Restore a backup</button></div></div>
      <div class="list-row"><span class="small muted">Weather data by Open-Meteo.com. Photos never leave this phone.</span></div>
      <button class="btn block sm danger" style="margin-top:8px" data-act="wipe">Delete everything</button>
    </div>`;
}

// ---------------------------------------------------------------- rapid add (camera)
let stream = null;
function queueHTML() {
  const list = [...S.drafts].sort((a, b) => b.createdAt - a.createdAt).slice(0, 12);
  if (!list.length) return '<p class="cam-status" style="align-self:center">Snapped photos line up here while they are processed.</p>';
  return list.map((d) => {
    const st = d.status === 'processing' ? '<span class="st busy" aria-label="Processing"></span>'
      : d.status === 'failed' ? '<span class="st fail" aria-label="Could not read">!</span>'
        : d.needsLook ? '<span class="st ask" aria-label="Needs a look">?</span>' : `<span class="st ready" aria-label="Ready">${ICON.check}</span>`;
    const img = d.thumbId ? `<img data-img="${d.thumbId}" data-eager alt="">` : '';
    return `<div class="qthumb">${img}${st}</div>`;
  }).join('');
}
function queueCounts() {
  const c = { ready: 0, busy: 0, ask: 0, failed: 0 };
  S.drafts.forEach((d) => {
    if (d.status === 'processing') c.busy++;
    else if (d.status === 'failed') c.failed++;
    else if (d.needsLook) c.ask++;
    else c.ready++;
  });
  return c;
}
function statusText() {
  const c = queueCounts();
  if (!S.drafts.length) return 'One piece at a time: lay it flat, snap, swap in the next.';
  return `${c.ready} ready · ${c.busy} removing the floor · ${c.ask} need a look${c.failed ? ' · ' + c.failed + ' failed' : ''}`;
}
function viewAdd() {
  return `<div class="camera-view">
    <div class="finder">
      <video id="cam" playsinline muted autoplay></video>
      <div id="cam-fallback" class="cam-fallback" hidden></div>
      <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
      <div class="flash" id="flash"></div>
      <div class="cam-top"><a class="icon-btn glass" href="#closet" aria-label="Close camera">${ICON.close}</a>
        <span class="cam-pill glass">Rapid add</span><span class="cam-pill" style="background:#fff;color:#16151A;font-weight:700" id="cam-count">${S.drafts.length} captured</span></div>
      <p class="cam-hint"><span>Plain floor · daylight · whole piece in frame</span></p>
    </div>
    <div class="cam-bottom">
      <div class="queue" id="queue">${queueHTML()}</div>
      <p class="cam-status" id="cam-status">${esc(statusText())}</p>
      <div class="cam-controls">
        <button class="cam-side" data-act="library">${ICON.library}Library</button>
        <button class="shutter" data-act="snap" aria-label="Take photo"><span></span></button>
        <a class="cam-side go" href="#review" id="review-btn">Review ${S.drafts.length}</a>
      </div>
    </div>
  </div>`;
}
function cameraFallback(msg) {
  const f = $('#cam-fallback');
  if (!f) return;
  f.hidden = false;
  f.innerHTML = `<p>${esc(msg)}</p><button class="btn primary" data-act="camera-input">${ICON.camera}Take a photo</button>
    <button class="btn" style="background:transparent;color:#fff;border-color:rgba(255,255,255,.4)" data-act="library">${ICON.library}Choose from library</button>`;
}
async function startCamera() {
  const v = $('#cam');
  if (!v) return;
  if (!navigator.mediaDevices?.getUserMedia) { cameraFallback('The live camera is not available here, but you can still take or choose photos.'); return; }
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
    if (S.view !== 'add' || !$('#cam')) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s;
    v.srcObject = s;
    await v.play().catch(() => {});
  } catch (e) {
    cameraFallback(e && e.name === 'NotAllowedError' ? 'Camera access was declined. You can allow it in Settings, or take and choose photos instead.' : 'The camera could not start. You can still take or choose photos.');
  }
}
function stopCamera() {
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
}
function updateQueueUI() {
  const q = $('#queue');
  if (q) { q.innerHTML = queueHTML(); hydrate(q); }
  const st = $('#cam-status'); if (st) st.textContent = statusText();
  const rb = $('#review-btn'); if (rb) rb.textContent = 'Review ' + S.drafts.length;
  const cc = $('#cam-count'); if (cc) cc.textContent = S.drafts.length + ' captured';
}

// ---------------------------------------------------------------- review
function reviewCard(d) {
  if (d.status === 'processing') {
    return `<article class="rcard"><div class="box"><div class="spinner"></div></div><b style="font-size:13px">New piece</b><span class="small muted">Removing the floor…</span></article>`;
  }
  if (d.status === 'failed') {
    return `<article class="rcard"><div class="box"><b style="font-size:22px;color:var(--accent-ink)">!</b></div><b style="font-size:13px">Couldn't read this photo</b>
      <div class="tools"><button data-act="discard" data-id="${d.id}">Remove</button></div></article>`;
  }
  return `<article class="rcard${d.needsLook ? ' ask' : ''}">
    <div class="box"><img data-img="${d.thumbId}" data-eager alt="">${d.cutOk ? '' : '<span class="warn">Floor not removed: the colours are too close. Retake on a lighter or darker floor, or Re-cut.</span>'}</div>
    <input class="name" data-draft="${d.id}" value="${esc(d.name)}" aria-label="Name" maxlength="80">
    <div class="meta"><select data-draft-section="${d.id}" aria-label="Category">${SECTIONS.map((s) => `<option value="${s.key}"${s.key === d.section ? ' selected' : ''}>${esc(s.short)}</option>`).join('')}</select><span>${esc(d.colour?.name || '')}</span></div>
    ${d.needsLook ? `<p class="q">${esc(d.question)}</p><div class="opts">${(d.options || []).map((k) => `<button data-act="answer" data-id="${d.id}" data-v="${k}">${esc(SECTION[k].short)}</button>`).join('')}</div>` : ''}
    <div class="tools"><button data-act="recut" data-id="${d.id}">Re-cut</button><button data-act="discard" data-id="${d.id}">Remove</button></div>
  </article>`;
}
function viewReview() {
  const c = queueCounts();
  const total = S.drafts.length;
  const head = `<div class="row" style="gap:10px"><a class="icon-btn" href="#add" aria-label="Back to camera">${ICON.back}</a>
    <div><h1 style="font-size:24px;margin:0">Review new pieces</h1><p class="small muted" style="margin:2px 0 0">${total} ${total === 1 ? 'photo' : 'photos'}${c.busy ? ' · ' + c.busy + ' still processing' : ''}</p></div></div>`;
  if (!total) {
    return `<div class="stack">${head}<div class="card empty"><h2>Nothing to review</h2><p>Snap some pieces or choose photos from your library.</p>
      <div class="row" style="justify-content:center"><a class="btn primary" href="#add">${ICON.camera}Open camera</a><a class="btn" href="#closet">Closet</a></div></div></div>`;
  }
  const shown = S.reviewTab === 'needs' ? S.drafts.filter((d) => d.needsLook || d.status === 'failed' || (d.status === 'ready' && !d.cutOk)) : S.drafts;
  const readyIds = S.drafts.filter((d) => d.status === 'ready' && !d.needsLook);
  return `<div class="stack" style="padding-bottom:110px">${head}
    <div class="seg" role="group" aria-label="Show"><button data-act="review-tab" data-v="needs" aria-pressed="${S.reviewTab === 'needs'}">Needs a look · ${c.ask}</button>
      <button data-act="review-tab" data-v="all" aria-pressed="${S.reviewTab === 'all'}">All · ${total}</button></div>
    ${shown.length ? `<div class="review-grid">${shown.map(reviewCard).join('')}</div>` : '<p class="muted" style="text-align:center">Nothing needs a look. Nice.</p>'}
  </div>
  <div class="review-bar">
    <button class="btn primary block" data-act="add-ready"${readyIds.length ? '' : ' disabled'}>Add ${readyIds.length} to your closet</button>
    ${c.ask ? `<button class="btn sm block" style="border-color:var(--line)" data-act="add-all">Add all ${c.ready + c.ask} using my best guesses</button>` : ''}
    <p>${c.busy ? c.busy + ' still processing. They stay here until ready.' : 'Tap a name to rename it. Re-cut if the floor shows.'}</p>
  </div>`;
}
function recutSheet(d) {
  const lvl = d.level ?? 2;
  return `<div class="grip"></div><div class="top" style="align-items:center"><h2>Re-cut</h2><button class="icon-btn" data-act="close-sheet" aria-label="Close">${ICON.close}</button></div>
    <div class="recut-preview">${S.recutBusy ? '<div class="spinner"></div>' : `<img data-img="${d.cutoutId}" data-eager alt="Cut-out preview">`}</div>
    <p class="small muted" style="margin:10px 0">If some floor is left, cut tighter. If part of the piece went missing, cut looser.</p>
    <div class="row"><button class="btn" style="flex:1" data-act="cut-level" data-v="${lvl - 1}"${lvl <= 0 || S.recutBusy ? ' disabled' : ''}>Looser</button>
      <span class="small" style="min-width:64px;text-align:center;font-weight:600">${d.keepWhole ? 'Whole photo' : 'Level ' + (lvl + 1) + ' of ' + CUT_LEVELS.length}</span>
      <button class="btn" style="flex:1" data-act="cut-level" data-v="${lvl + 1}"${lvl >= CUT_LEVELS.length - 1 || S.recutBusy ? ' disabled' : ''}>Tighter</button></div>
    <div class="row" style="margin-top:10px"><button class="btn sm" style="flex:1;border-color:var(--line)" data-act="cut-whole"${S.recutBusy ? ' disabled' : ''}>Keep the whole photo</button>
      <button class="btn sm dark" style="flex:1" data-act="close-sheet">Done</button></div>`;
}

// ---------------------------------------------------------------- rendering
const VIEWS = { today: viewToday, closet: viewCloset, add: viewAdd, review: viewReview };

function render() {
  const view = $('#view');
  // keep scroll positions of rails across re-renders
  const scrolls = {};
  $$('[data-scroll]', view).forEach((el) => { scrolls[el.dataset.scroll] = el.scrollLeft; });
  const y = window.scrollY;
  document.body.classList.toggle('camera', S.view === 'add');
  view.classList.toggle('full', S.view === 'add');
  view.innerHTML = VIEWS[S.view]();
  $$('[data-scroll]', view).forEach((el) => { if (scrolls[el.dataset.scroll]) el.scrollLeft = scrolls[el.dataset.scroll]; });
  if (render.sameView === S.view) window.scrollTo(0, y);
  render.sameView = S.view;
  $$('#tabs a').forEach((a) => {
    const cur = a.dataset.tab === S.view || (S.view === 'review' && a.dataset.tab === 'add');
    if (cur) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const badge = $('#tab-badge');
  badge.hidden = !S.drafts.length;
  badge.textContent = S.drafts.length;
  hydrate(view);
}

async function renderSheet() {
  const root = $('#sheet-root');
  let content = '';
  let label = '';
  if (S.sheet === 'item') { const it = byId(S.open); if (!it) { closeSheet(); return; } content = itemSheet(it); label = it.name; }
  else if (S.sheet === 'settings') { content = await settingsSheet(); label = 'Settings'; }
  else if (S.sheet === 'recut') { const d = S.drafts.find((x) => x.id === S.recutId); if (!d) { closeSheet(); return; } content = recutSheet(d); label = 'Re-cut'; }
  const existing = $('.sheet', root);
  if (existing) { existing.innerHTML = content; existing.setAttribute('aria-label', label); }
  else {
    root.innerHTML = `<button class="backdrop" data-act="close-sheet" aria-label="Close" tabindex="-1"></button><section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(label)}">${content}</section>`;
    requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('sheet-open')));
  }
  hydrate(root);
}
function openSheet(kind) { S.sheet = kind; renderSheet(); }
function closeSheet() {
  const wasItem = S.sheet === 'item' ? S.open : null;
  document.body.classList.remove('sheet-open');
  S.sheet = null; S.open = null; S.editing = false; S.recutId = null;
  setTimeout(() => { if (!S.sheet) $('#sheet-root').innerHTML = ''; }, 400);
  if (wasItem) $$(`[data-id="${wasItem}"]`).forEach((el) => el.classList.remove('viewing'));
}

function route() {
  const v = (location.hash || '#today').slice(1);
  const next = VIEWS[v] ? v : 'today';
  if (next !== 'add') stopCamera();
  if (S.sheet) closeSheet();
  S.view = next;
  render();
  if (next === 'add') startCamera();
  if (next !== S.lastView) window.scrollTo(0, 0);
  S.lastView = next;
}

// ---------------------------------------------------------------- actions
async function setOut(it, reason) {
  const now = Date.now();
  const next = { ...it, out: reason, outSince: now };
  if (reason === 'Worn today' && !(it.lastWorn && it.lastWorn >= startOfToday())) { next.worn = (it.worn || 0) + 1; next.lastWorn = now; }
  await saveItem(next);
}

const ACT = {
  async open(el) {
    S.open = el.dataset.id; S.editing = false;
    $$(`[data-id="${S.open}"]`).forEach((x) => { if (x.closest('.wardrobe')) x.classList.add('viewing'); });
    openSheet('item');
  },
  'close-sheet': () => closeSheet(),
  settings: () => openSheet('settings'),
  async weather() { await refreshWeather(true); },
  async occasion(el) {
    S.occasion = el.dataset.v; await db.setMeta('occasion', S.occasion);
    S.look = null; render(); await ensureLook(); render();
  },
  async another() { await ensureLook('another'); render(); },
  async wear() {
    if (!S.look?.pieces) return;
    for (const it of Object.values(S.look.pieces)) await setOut(byId(it.id), 'Worn today');
    const rec = await db.getMeta('look');
    rec.worn = true; await db.setMeta('look', rec);
    S.look = { ...rec, pieces: lookPieces(rec) };
    render();
    toast('Have a good day. Those pieces are marked as out.');
  },
  async 'put-back-stale'() {
    const t0 = startOfToday();
    for (const it of S.items.filter((i) => i.out === 'Worn today' && i.outSince < t0)) await saveItem({ ...it, out: null, outSince: null });
    await ensureLook(); render(); toast('Back in the closet');
  },
  'closet-view'(el) { S.closetView = el.dataset.v; render(); },
  jump(el) { const t = $('#sec-' + el.dataset.sec); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  'see-all'(el) { S.closetView = 'grid'; S.cat = el.dataset.sec; S.status = 'any'; render(); window.scrollTo(0, 0); },
  cat(el) { S.cat = el.dataset.v; render(); },
  status(el) { S.status = S.status === el.dataset.v ? 'any' : el.dataset.v; render(); },
  sort() { S.sort = { colour: 'worn', worn: 'newest', newest: 'colour' }[S.sort]; render(); },
  async 'set-out'(el) { await setOut(byId(S.open), el.dataset.v); await afterItemChange(); },
  async 'put-back'() { const it = byId(S.open); await saveItem({ ...it, out: null, outSince: null }); await afterItemChange(); toast('Back in the closet'); },
  edit() { S.editing = true; renderSheet(); },
  'cancel-edit'() { S.editing = false; renderSheet(); },
  'toggle-season'(el) { el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'); },
  async 'save-edit'() {
    const it = byId(S.open);
    const colourBase = $('#f-colour').value;
    const pal = PALETTE_BY_NAME[colourBase];
    const next = {
      ...it, name: $('#f-name').value.trim() || it.name, section: $('#f-section').value,
      fabric: $('#f-fabric').value.trim(), notes: $('#f-notes').value.trim(),
      seasons: $$('[data-act="toggle-season"][aria-pressed="true"]').map((b) => b.dataset.v)
    };
    if (pal && colourBase !== it.colourBase) Object.assign(next, { colour: pal.name, colourBase: pal.name, colourHex: pal.hex, order: pal.order, neutral: pal.neutral, lab: pal.lab });
    await saveItem(next);
    S.editing = false;
    await afterItemChange();
    toast('Saved');
  },
  async 'delete-item'() {
    const it = byId(S.open);
    if (!confirm('Delete "' + it.name + '" from your closet? This cannot be undone.')) return;
    await db.del('items', it.id);
    await db.delMany('images', [it.cutoutId, it.thumbId]);
    forget(it.cutoutId); forget(it.thumbId);
    S.items = S.items.filter((x) => x.id !== it.id);
    closeSheet();
    await ensureLook(); render(); toast('Deleted');
  },
  library() { $('#pick-library').click(); },
  'camera-input'() { $('#pick-camera').click(); },
  async snap() {
    const v = $('#cam');
    if (!stream || !v || !v.videoWidth) { $('#pick-camera').click(); return; }
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    const f = $('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
    await queuePhotos([blob]);
  },
  'review-tab'(el) { S.reviewTab = el.dataset.v; render(); },
  async answer(el) { await setDraftSection(el.dataset.id, el.dataset.v); },
  async discard(el) { await discardDraft(el.dataset.id); },
  recut(el) { S.recutId = el.dataset.id; openSheet('recut'); },
  async 'cut-level'(el) { await doRecut(+el.dataset.v, false); },
  async 'cut-whole'() { await doRecut(2, true); },
  async 'add-ready'() { await commitDrafts(S.drafts.filter((d) => d.status === 'ready' && !d.needsLook).map((d) => d.id)); },
  async 'add-all'() { await commitDrafts(S.drafts.filter((d) => d.status === 'ready').map((d) => d.id)); },
  async unit(el) { S.settings.unit = el.dataset.v; await saveSettings(); renderSheet(); render(); },
  async relocate() { await resetLocation(); closeSheet(); await refreshWeather(true); },
  async persist() {
    const ok = await navigator.storage?.persist?.();
    toast(ok ? 'Your closet is protected' : 'The phone did not allow it. Adding the app to your Home Screen helps.');
    renderSheet();
  },
  async export() {
    toast('Preparing your backup…');
    try {
      const blob = await exportBackup();
      const r = await deliver(blob, 'closet-backup-' + new Date().toISOString().slice(0, 10) + '.zip');
      if (r !== 'cancelled') toast('Backup ready (' + (blob.size / 1048576).toFixed(1) + ' MB)');
    } catch (e) { console.error(e); toast('Backup failed: ' + e.message); }
  },
  import() { $('#pick-backup').click(); },
  async wipe() {
    if (!confirm('Delete every piece and photo from this phone? Save a backup first if you might want them back.')) return;
    if (!confirm('Really delete everything?')) return;
    for (const s of ['items', 'drafts', 'images', 'meta']) await db.clear(s);
    S.items = []; S.drafts = []; S.look = null; S.weather = null;
    closeSheet(); render(); toast('Everything was deleted');
  }
};

async function afterItemChange() {
  await ensureLook();
  render();
  if (S.sheet === 'item') renderSheet();
}

async function setDraftSection(id, key) {
  const d = S.drafts.find((x) => x.id === id);
  if (!d) return;
  const patch = { section: key, needsLook: false };
  if (!d.nameEdited) patch.name = (d.colour?.name || '') + ' ' + SECTION[key].noun;
  await updateDraft(id, patch);
}

async function doRecut(level, whole) {
  const id = S.recutId;
  if (!id) return;
  S.recutBusy = true; renderSheet();
  try {
    await recut(id, Math.max(0, Math.min(CUT_LEVELS.length - 1, level)), whole);
    forget('c-' + id); forget('t-' + id);
    await loadDrafts();
  } catch (e) { toast('Re-cut failed: ' + e.message); }
  S.recutBusy = false;
  renderSheet();
  if (S.view === 'review') render();
}

async function commitDrafts(ids) {
  if (!ids.length) return;
  const n = await addToCloset(ids);
  await loadItems(); await loadDrafts();
  await ensureLook();
  toast(`Added ${n} ${n === 1 ? 'piece' : 'pieces'} to your closet`);
  if (!S.drafts.length) location.hash = '#closet'; else render();
}

async function queuePhotos(files) {
  if (!files.length) return 0;
  if (navigator.storage?.persist && !(await db.getMeta('askedPersist'))) {
    await db.setMeta('askedPersist', true);
    navigator.storage.persist().catch(() => {});
  }
  const n = await enqueue(files);
  return n;
}

async function refreshWeather(force = false) {
  S.weatherState = 'loading';
  if (S.view === 'today') render();
  try {
    S.weather = await getWeather(force);
    S.weatherState = 'ok';
    S.hasLocation = true;
  } catch (e) {
    S.weatherState = 'error';
    S.weatherErr = e.message || 'Weather unavailable';
  }
  await ensureLook();
  if (S.view === 'today') render();
}

// ---------------------------------------------------------------- events
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  try { await fn(el, e); } catch (err) { console.error(err); toast('Something went wrong: ' + (err.message || err)); }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'q') {
    S.q = e.target.value;
    const box = $('#grid-results');
    if (box) { box.innerHTML = gridResultsHTML(); hydrate(box); }
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.matches('input.name[data-draft]')) {
    await updateDraft(t.dataset.draft, { name: t.value.trim() || 'New piece', nameEdited: true });
  } else if (t.matches('select[data-draft-section]')) {
    await setDraftSection(t.dataset.draftSection, t.value);
  } else if (t.id === 'pick-library' || t.id === 'pick-camera') {
    const files = [...t.files];
    t.value = '';
    if (!files.length) return;
    toast(files.length === 1 ? 'Processing your photo…' : `Processing ${files.length} photos…`);
    await queuePhotos(files);
    if (S.view !== 'add' && S.view !== 'review') location.hash = '#review';
  } else if (t.id === 'pick-backup') {
    const f = t.files[0];
    t.value = '';
    if (!f) return;
    try {
      const n = await importBackup(f);
      await loadItems(); await ensureLook(); closeSheet(); render();
      toast(`Restored ${n} pieces`);
    } catch (err) { toast(err.message); }
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.sheet) closeSheet();
});

let pendingRender = false;
onQueueChange(async () => {
  await loadDrafts();
  const badge = $('#tab-badge');
  badge.hidden = !S.drafts.length;
  badge.textContent = S.drafts.length;
  if (S.view === 'add') updateQueueUI();
  else if (S.view === 'review') {
    if (document.activeElement && document.activeElement.matches('input.name, select') && $('#view').contains(document.activeElement)) pendingRender = true;
    else render();
  }
});
document.addEventListener('focusout', () => {
  if (pendingRender) { pendingRender = false; setTimeout(() => { if (S.view === 'review') render(); }, 50); }
});

window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopCamera();
  else if (S.view === 'add' && !stream) startCamera();
});

// ---------------------------------------------------------------- start
async function init() {
  S.settings = { unit: 'C', ...(await db.getMeta('settings', {})) };
  S.occasion = await db.getMeta('occasion', 'Casual');
  await loadItems();
  await loadDrafts();
  S.weather = await db.getMeta('weather');
  S.hasLocation = !!(await db.getMeta('location'));
  await ensureLook();
  route();
  resume();
  if (S.hasLocation) refreshWeather();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
init();
