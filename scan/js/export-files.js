/** Build Excel and ZIP exports on this phone. No network calls. */
import { CSV_FIELDS, toCsv } from "./messages.js";
import { formatPhoneDisplay } from "./parser.js";
import { photoBlob, thumbBlob } from "./photos.js";

export function loadScriptOnce(src) {
  const existing = document.querySelector(`script[data-vendor="${src}"]`);
  if (existing) {
    if (existing.dataset.loaded === "1") return Promise.resolve();
    return new Promise((resolve, reject) => {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Could not load " + src)), { once: true });
    });
  }
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.dataset.vendor = src;
    s.onload = () => { s.dataset.loaded = "1"; resolve(); };
    s.onerror = () => reject(new Error("Could not load a needed file. Open once on Wi-Fi, then try again."));
    document.head.appendChild(s);
  });
}

export async function ensureExportLibs() {
  await loadScriptOnce("./vendor/exceljs/exceljs.min.js");
  await loadScriptOnce("./vendor/jszip/jszip.min.js");
  if (typeof ExcelJS === "undefined" || typeof JSZip === "undefined") {
    throw new Error("Export libraries failed to load.");
  }
}

export function safeFilePart(s, fallback) {
  const t = String(s || "")
    .replace(/[/\\?%*:|"<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ +/g, "-")
    .slice(0, 40);
  return t || fallback;
}

export function photoFileName(index, contact) {
  const n = String(index + 1).padStart(3, "0");
  return `${n}_${safeFilePart(contact.name, "no-name")}_${safeFilePart(contact.company, "no-company")}.jpg`;
}

export async function buildXlsx(contacts, photoMap) {
  await ensureExportLibs();
  const wb = new ExcelJS.Workbook();
  wb.creator = "AM∞ Summit Cards";
  const ws = wb.addWorksheet("Contacts", { views: [{ state: "frozen", ySplit: 1 }] });
  const headers = ["Photo", ...CSV_FIELDS];
  ws.addRow(headers);
  ws.getRow(1).font = { bold: true };
  ws.getColumn(1).width = 16;
  const widths = {
    saved_at: 18, name: 22, role: 22, company: 28, phone: 16, phone_display: 18,
    phone2: 16, email: 28, website: 24, demos: 22, followed_up: 12, notes: 30, id: 14,
  };
  headers.slice(1).forEach((h, i) => { ws.getColumn(i + 2).width = widths[h] || 16; });

  for (let i = 0; i < contacts.length; i++) {
    const c = contacts[i];
    const row = {
      ...Object.fromEntries(CSV_FIELDS.map((k) => [k, c[k] ?? ""])),
      phone_display: formatPhoneDisplay(c.phone || ""),
      demos: (c.demos || []).join(", "),
      followed_up: c.followed_up ? "yes" : "",
    };
    const values = ["", ...CSV_FIELDS.map((k) => (k === "phone" ? String(row[k] ?? "") : row[k]))];
    const excelRow = ws.addRow(values);
    const rec = photoMap.get(c.id);
    const thumb = thumbBlob(rec);
    if (thumb) {
      const buf = await thumb.arrayBuffer();
      const imgId = wb.addImage({ buffer: buf, extension: "jpeg" });
      const aspect = rec && rec.w && rec.h ? rec.w / rec.h : 1.75;
      const height = 54;
      const width = Math.max(40, Math.round(height * aspect));
      ws.addImage(imgId, {
        tl: { col: 0, row: i + 1 },
        ext: { width, height },
        editAs: "oneCell",
      });
      excelRow.height = 48;
    }
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export async function buildPhotosZip(contacts, photoMap) {
  await ensureExportLibs();
  const zip = new JSZip();
  zip.file("summit_contacts.csv", toCsv(contacts));
  let photoCount = 0;
  for (let i = 0; i < contacts.length; i++) {
    const c = contacts[i];
    const blob = photoBlob(photoMap.get(c.id));
    if (!blob) continue;
    zip.file(photoFileName(i, c), blob);
    photoCount++;
  }
  const out = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  return { blob: out, photoCount };
}
