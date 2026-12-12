// Builds a daily outfit from pieces that are in the closet, scored on colour,
// weather, the occasion and how recently each piece was worn.
import { SECTION } from './catalog.js';
import { hueDistance } from './colour.js';

const DAY = 86400000;

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

const OCCASION_FIT = {
  Casual: { tees: 8, denim: 8, knits: 4, tops: 2, trousers: 0, dresses: 2, coats: 0 },
  Work: { tops: 8, trousers: 8, knits: 4, coats: 3, dresses: 4, denim: -8, tees: -10 },
  Dinner: { dresses: 10, tops: 5, trousers: 4, knits: 2, denim: 0, tees: -6, coats: 2 }
};

function daysSince(t, now) {
  return t ? Math.floor((now - t) / DAY) : 999;
}

function score(o, ctx) {
  const parts = [o.outer, o.mid, o.top, o.bottom, o.dress, o.shoes].filter(Boolean);
  let s = 62;
  const reasons = [];
  // colour harmony
  const accents = parts.filter((p) => !p.neutral);
  if (accents.length === 0) { s += 8; reasons.push([3, 'Easy neutral palette']); }
  else if (accents.length === 1) { s += 12; reasons.push([5, 'One accent colour: ' + accents[0].colourBase.toLowerCase()]); }
  else {
    let clash = false;
    for (let i = 0; i < accents.length; i++) for (let j = i + 1; j < accents.length; j++) {
      const h = hueDistance(accents[i].lab || [50, 0, 0], accents[j].lab || [50, 0, 0]);
      if (h > 35 && h < 150) clash = true;
    }
    if (clash) s -= 14; else { s += 4; reasons.push([2, 'Colours from the same family']); }
  }
  const upper = o.dress || o.top, lower = o.bottom;
  if (upper && lower && upper.lab && lower.lab) {
    const dl = Math.abs(upper.lab[0] - lower.lab[0]);
    if (dl > 25) { s += 5; reasons.push([2, 'Good light-dark contrast']); }
  }
  // weather
  const t = ctx.tempC;
  if (t != null) {
    if (t <= 14 && o.outer) { s += 8; reasons.push([6, 'Coat for ' + ctx.tempLabel]); }
    if (t <= 14 && !o.outer && ctx.hasOuter) s -= 12;
    if (t <= 6 && (o.mid || (o.top && o.top.section === 'knits'))) { s += 5; reasons.push([4, 'Warm knit layer']); }
    if (t >= 22 && (o.outer || o.top?.section === 'knits')) s -= 10;
  }
  // occasion
  const fit = OCCASION_FIT[ctx.occasion] || {};
  let occ = 0;
  parts.forEach((p) => { occ += fit[p.section] || 0; });
  s += Math.round(occ * 0.6);
  if (occ >= 12) reasons.push([5, ctx.occasion === 'Work' ? 'Polished enough for work' : ctx.occasion === 'Dinner' ? 'Dressed up for dinner' : 'Relaxed and easy']);
  // rotation: recently worn pieces cost points; one small bonus for bringing something back
  let bonus = 0;
  parts.forEach((p) => {
    const d = daysSince(p.lastWorn, ctx.now);
    if (d < 3) s -= 7;
    else if (!bonus && d >= 30 && p.worn > 0) { bonus = 3; reasons.push([3, 'Brings back your ' + p.name.toLowerCase()]); }
    else if (!bonus && p.worn === 0 && ctx.now - (p.addedAt || 0) > 7 * 86400000) { bonus = 2; reasons.push([3, 'First outing for your ' + p.name.toLowerCase()]); }
  });
  s += bonus;
  reasons.sort((a, b) => b[0] - a[0]);
  return { score: Math.max(40, Math.min(98, Math.round(s))), reasons: [...new Set(reasons.map((r) => r[1]))].slice(0, 3) };
}

// items: closet items. Returns { pieces:{outer,mid,top,bottom,dress,shoes}, score, reasons } or { missing:[...] }
export function suggest(items, ctx, seed = 1) {
  const now = ctx.now || Date.now();
  const inCloset = items.filter((i) => !i.out);
  const by = (role) => inCloset.filter((i) => SECTION[i.section]?.role === role);
  const tops = by('top'), bottoms = by('bottom'), dresses = by('dress'), outers = by('outer'), shoes = by('shoes');
  const knits = inCloset.filter((i) => i.section === 'knits');
  const missing = [];
  if (!dresses.length && (!tops.length || !bottoms.length)) {
    if (!tops.length) missing.push('a top');
    if (!bottoms.length) missing.push('trousers, jeans or a skirt');
  }
  if (missing.length) return { missing };

  const r = rng(seed * 2654435761);
  const full = { ...ctx, now, hasOuter: outers.length > 0 };
  const results = [];
  for (let n = 0; n < 240; n++) {
    const o = {};
    const dressChance = !tops.length || !bottoms.length ? 1 : ctx.occasion === 'Dinner' ? 0.45 : 0.15;
    if (dresses.length && r() < dressChance) o.dress = pick(r, dresses);
    else {
      o.top = pick(r, tops);
      o.bottom = pick(r, bottoms);
      if (ctx.tempC != null && ctx.tempC <= 6 && o.top.section !== 'knits' && knits.length && r() < 0.6) o.mid = pick(r, knits);
    }
    if (outers.length && (ctx.tempC == null ? r() < 0.4 : ctx.tempC <= 14 || r() < 0.15)) o.outer = pick(r, outers);
    if (shoes.length) o.shoes = pick(r, shoes);
    results.push({ o, ...score(o, full) });
  }
  results.sort((a, b) => b.score - a.score);
  // vary between the strongest few so "Another look" gives something new
  const top = results.slice(0, 8);
  const chosen = top[Math.floor(r() * Math.min(4, top.length))];
  return { pieces: chosen.o, score: chosen.score, reasons: chosen.reasons };
}
