/** Browser OCR with tesseract.js (English only). Card photos stay in memory and are never saved. */
import { parseCard } from "./parser.js";

const vendor = new URL("../vendor/", import.meta.url);
let workerPromise = null;
let progressCb = null;

export function onProgress(cb) { progressCb = cb; }

export function startOcrLoad() {
  if (!workerPromise) workerPromise = loadWorker();
  return workerPromise;
}

async function loadWorker() {
  if (typeof Tesseract === "undefined") throw new Error("tesseract.js failed to load");
  const worker = await Tesseract.createWorker("eng", 1, {
    workerPath: new URL("tesseract/worker.min.js", vendor).href,
    corePath: new URL("tesseract/", vendor).href,
    langPath: new URL("tessdata", vendor).href,
    workerBlobURL: false,
    logger: (m) => { if (progressCb) progressCb(m); },
  });
  // Sparse text works best on visiting cards (PSM 11). Auto (3) is the fallback.
  await worker.setParameters({ tessedit_pageseg_mode: "11" });
  return worker;
}

export async function preprocess(fileOrBlob) {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(fileOrBlob, { imageOrientation: "from-image" });
      try { return drawAndEnhance(bmp); } finally { if (bmp.close) bmp.close(); }
    } catch (_) { /* fall through to Image */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fileOrBlob);
    const img = new Image();
    img.onload = () => {
      try { resolve(drawAndEnhance(img)); }
      catch (e) { reject(e); }
      finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not open this photo")); };
    img.src = url;
  });
}

function drawAndEnhance(img) {
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  const maxSide = 1800, minSide = 1100;
  let scale = 1;
  if (Math.max(w, h) > maxSide) scale = maxSide / Math.max(w, h);
  else if (Math.max(w, h) < minSide) scale = minSide / Math.max(w, h);
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = cw; canvas.height = ch;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, cw, ch);
  const image = ctx.getImageData(0, 0, cw, ch);
  const d = image.data;
  const lum = new Uint8Array(cw * ch);
  let sum = 0;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    lum[p] = y; sum += y;
  }
  const mean = sum / lum.length;
  const invert = mean < 110; // dark card, light text
  // percentile stretch (autocontrast)
  const hist = new Array(256).fill(0);
  for (let i = 0; i < lum.length; i++) hist[lum[i]]++;
  const loCut = lum.length * 0.01, hiCut = lum.length * 0.99;
  let acc = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= loCut) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= lum.length - hiCut) { hi = v; break; } }
  const span = Math.max(1, hi - lo);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    let y = ((lum[p] - lo) * 255) / span;
    if (y < 0) y = 0; if (y > 255) y = 255;
    if (invert) y = 255 - y;
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function linesFrom(data) {
  if (data.lines && data.lines.length) {
    return data.lines.map((l) => ({
      text: (l.text || "").replace(/\s+/g, " ").trim(),
      height: l.bbox ? Math.max(1, l.bbox.y1 - l.bbox.y0) : 0,
    })).filter((l) => l.text);
  }
  return (data.text || "").split(/\n+/).map((t) => ({ text: t.trim(), height: 0 })).filter((l) => l.text);
}

export async function scanImage(fileOrBlob) {
  const worker = await startOcrLoad();
  const canvas = await preprocess(fileOrBlob);
  let rec = await worker.recognize(canvas);
  let lines = linesFrom(rec.data);
  // If the name-heavy pass looks empty, retry automatic page segmentation.
  if (lines.length < 3) {
    rec = await worker.recognize(canvas, { tessedit_pageseg_mode: "3" });
    const alt = linesFrom(rec.data);
    if (alt.length > lines.length) lines = alt;
  }
  const card = parseCard(lines);
  return { card, lines, confidence: rec.data.confidence || 0 };
}
