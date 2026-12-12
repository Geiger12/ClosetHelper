// Backup and restore: the whole closet (pieces + pictures) as one .zip file.
// Uses a minimal "stored" (uncompressed) zip so it works without libraries.
import { db } from './db.js';

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function makeZip(files) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const data = new Uint8Array(await f.blob.arrayBuffer());
    const name = enc.encode(f.name);
    const crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true);
    parts.push(h.buffer, name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    central.push(c.buffer, name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((s, p) => s + p.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, size, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
}

async function readZip(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const dv = new DataView(buf.buffer);
  let eo = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; }
  if (eo < 0) throw new Error('This is not a closet backup file');
  const count = dv.getUint16(eo + 10, true);
  let p = dv.getUint32(eo + 16, true);
  const dec = new TextDecoder();
  const out = {};
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Backup file is damaged');
    const method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
    if (method !== 0) throw new Error('Backup file was re-compressed; please use the original file');
    const lnl = dv.getUint16(local + 26, true), lxl = dv.getUint16(local + 28, true);
    const start = local + 30 + lnl + lxl;
    out[name] = buf.subarray(start, start + size);
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

const EXT = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' };
const TYPE = { png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg' };

export async function exportBackup() {
  const items = await db.all('items');
  const files = [{ name: 'closet.json', blob: new Blob([JSON.stringify({ app: 'closet', version: 1, exportedAt: new Date().toISOString(), items })], { type: 'application/json' }) }];
  for (const it of items) {
    for (const id of [it.cutoutId, it.thumbId]) {
      const b = await db.getImage(id);
      if (b) files.push({ name: 'images/' + id + '.' + (EXT[b.type] || 'png'), blob: b });
    }
  }
  return makeZip(files);
}

export async function importBackup(file) {
  const entries = await readZip(file);
  if (!entries['closet.json']) throw new Error('This is not a closet backup file');
  const data = JSON.parse(new TextDecoder().decode(entries['closet.json']));
  if (!Array.isArray(data.items)) throw new Error('Backup has no pieces');
  const images = [];
  for (const [name, bytes] of Object.entries(entries)) {
    if (!name.startsWith('images/')) continue;
    const file = name.slice(7);
    const dot = file.lastIndexOf('.');
    const id = file.slice(0, dot), ext = file.slice(dot + 1);
    images.push({ id, blob: new Blob([bytes.slice()], { type: TYPE[ext] || 'image/png' }) });
  }
  await db.putMany('images', images);
  await db.putMany('items', data.items);
  return data.items.length;
}

export async function deliver(blob, filename) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  return 'downloaded';
}
