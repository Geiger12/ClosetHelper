// Loads image blobs from IndexedDB into object URLs, only when they scroll into view.
import { db } from './db.js';

const urls = new Map(); // id -> object URL
const pending = new Map(); // id -> Promise<url>

export function urlFor(id) {
  if (!id) return Promise.resolve(null);
  if (urls.has(id)) return Promise.resolve(urls.get(id));
  if (pending.has(id)) return pending.get(id);
  const p = db.getImage(id).then((blob) => {
    pending.delete(id);
    if (!blob) return null;
    const u = URL.createObjectURL(blob);
    urls.set(id, u);
    return u;
  });
  pending.set(id, p);
  return p;
}

export function forget(id) {
  if (urls.has(id)) {
    URL.revokeObjectURL(urls.get(id));
    urls.delete(id);
  }
}

const io = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        io.unobserve(e.target);
        load(e.target);
      }
    });
  }, { rootMargin: '400px 400px' })
  : null;

function load(img) {
  const id = img.dataset.img;
  urlFor(id).then((u) => {
    if (u && img.dataset.img === id) {
      img.src = u;
      img.classList.add('loaded');
    }
  });
}

// Call after rendering: finds <img data-img="..."> without a src and loads them lazily.
export function hydrate(root = document) {
  root.querySelectorAll('img[data-img]').forEach((img) => {
    const id = img.dataset.img;
    if (urls.has(id)) {
      img.src = urls.get(id);
      img.classList.add('loaded');
    } else if (io && !img.hasAttribute('data-eager')) {
      io.observe(img);
    } else {
      load(img);
    }
  });
}
