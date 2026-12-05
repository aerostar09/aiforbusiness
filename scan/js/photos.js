/** Card photos live only on this phone (IndexedDB). Nothing is uploaded. */

const DB_NAME = "am-summit-cards-photos";
const DB_VERSION = 1;
const STORE = "photos";
const MAX_EDGE = 1200;
const MAX_BYTES = 250000;
const THUMB_EDGE = 240;

let dbPromise = null;

export function openPhotosDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Could not open photo storage"));
    });
  }
  return dbPromise;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("photo storage aborted"));
  });
}

function normalizeRecord(value) {
  if (!value) return null;
  if (value instanceof Blob) {
    return { v: 1, photo: value, thumb: value, w: 0, h: 0 };
  }
  if (value.photo instanceof Blob) {
    return {
      v: 1,
      photo: value.photo,
      thumb: value.thumb instanceof Blob ? value.thumb : value.photo,
      w: value.w || 0,
      h: value.h || 0,
    };
  }
  return null;
}

export function photoBlob(rec) {
  return rec && rec.photo instanceof Blob ? rec.photo : null;
}

export function thumbBlob(rec) {
  if (!rec) return null;
  if (rec.thumb instanceof Blob) return rec.thumb;
  if (rec.photo instanceof Blob) return rec.photo;
  return null;
}

export async function savePhotoRecord(id, record) {
  const db = await openPhotosDb();
  const tx = db.transaction(STORE, "readwrite");
  tx.objectStore(STORE).put(record, id);
  await txDone(tx);
}

export async function getPhotoRecord(id) {
  const db = await openPhotosDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).get(id);
    req.onsuccess = () => resolve(normalizeRecord(req.result));
    req.onerror = () => reject(req.error);
  });
}

export async function getPhotoMap(ids) {
  const db = await openPhotosDb();
  const out = new Map();
  if (!ids.length) return out;
  const tx = db.transaction(STORE, "readonly");
  const store = tx.objectStore(STORE);
  for (const id of ids) {
    const req = store.get(id);
    req.onsuccess = () => {
      const rec = normalizeRecord(req.result);
      if (rec) out.set(id, rec);
    };
  }
  await txDone(tx);
  return out;
}

export async function deletePhoto(id) {
  const db = await openPhotosDb();
  const tx = db.transaction(STORE, "readwrite");
  tx.objectStore(STORE).delete(id);
  await txDone(tx);
}

export async function keepOnlyPhotos(ids) {
  const db = await openPhotosDb();
  const keep = new Set(ids);
  const tx = db.transaction(STORE, "readwrite");
  const store = tx.objectStore(STORE);
  const req = store.openCursor();
  req.onsuccess = () => {
    const cursor = req.result;
    if (!cursor) return;
    if (!keep.has(cursor.key)) cursor.delete();
    cursor.continue();
  };
  await txDone(tx);
}

export async function sumPhotoBytes() {
  const db = await openPhotosDb();
  let total = 0;
  const tx = db.transaction(STORE, "readonly");
  const req = tx.objectStore(STORE).openCursor();
  req.onsuccess = () => {
    const cursor = req.result;
    if (!cursor) return;
    const rec = normalizeRecord(cursor.value);
    if (rec) {
      total += rec.photo && rec.photo.size ? rec.photo.size : 0;
      if (rec.thumb && rec.thumb !== rec.photo) total += rec.thumb.size || 0;
    }
    cursor.continue();
  };
  await txDone(tx);
  return total;
}

export async function requestPersistentStorage() {
  try {
    if (!navigator.storage || typeof navigator.storage.persist !== "function") {
      return { supported: false, persisted: false };
    }
    const already = typeof navigator.storage.persisted === "function"
      ? await navigator.storage.persisted()
      : false;
    if (already) return { supported: true, persisted: true };
    const ok = await navigator.storage.persist();
    return { supported: true, persisted: !!ok };
  } catch {
    return { supported: false, persisted: false };
  }
}

export async function isPersisted() {
  try {
    if (!navigator.storage || typeof navigator.storage.persisted !== "function") return null;
    return await navigator.storage.persisted();
  } catch {
    return null;
  }
}

export async function storageInfo() {
  let usage = 0, quota = 0;
  try {
    if (navigator.storage && typeof navigator.storage.estimate === "function") {
      const e = await navigator.storage.estimate();
      usage = e.usage || 0;
      quota = e.quota || 0;
    }
  } catch { /* some Safari versions lack estimate() */ }
  let photosBytes = 0;
  try { photosBytes = await sumPhotoBytes(); } catch { photosBytes = 0; }
  const persisted = await isPersisted();
  const ratio = quota > 0 ? usage / quota : 0;
  const remaining = quota > 0 ? quota - usage : Infinity;
  const nearLimit = (quota > 0 && (ratio >= 0.8 || remaining < 8 * 1024 * 1024)) || photosBytes >= 40 * 1024 * 1024;
  return { usage, quota, photosBytes, persisted, nearLimit };
}

export function formatBytes(n) {
  if (!n || n < 0) return "0 KB";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function loadImageElement(fileOrBlob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fileOrBlob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not open this photo")); };
    img.src = url;
  });
}

function loadImage(fileOrBlob) {
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(fileOrBlob, { imageOrientation: "from-image" })
      .catch(() => createImageBitmap(fileOrBlob))
      .catch(() => loadImageElement(fileOrBlob));
  }
  return loadImageElement(fileOrBlob);
}

function drawToCanvas(img, maxEdge) {
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (!w || !h) throw new Error("Photo has no size");
  const scale = Math.max(w, h) > maxEdge ? maxEdge / Math.max(w, h) : 1;
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, cw, ch);
  return { canvas, w: cw, h: ch };
}

function canvasToJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error("Could not compress the photo"));
      else resolve(blob);
    }, "image/jpeg", quality);
  });
}

async function jpegAtMost(canvas, maxBytes) {
  let blob = await canvasToJpeg(canvas, 0.85);
  if (blob.size <= maxBytes) return blob;
  for (const q of [0.8, 0.72, 0.64, 0.55, 0.45]) {
    blob = await canvasToJpeg(canvas, q);
    if (blob.size <= maxBytes) return blob;
  }
  return blob;
}

export async function compressCardPhoto(fileOrBlob) {
  const img = await loadImage(fileOrBlob);
  try {
    const full = drawToCanvas(img, MAX_EDGE);
    const photo = await jpegAtMost(full.canvas, MAX_BYTES);
    const small = drawToCanvas(img, THUMB_EDGE);
    const thumb = await canvasToJpeg(small.canvas, 0.7);
    return { v: 1, photo, thumb, w: full.w, h: full.h };
  } finally {
    if (img && img.close) img.close();
  }
}
