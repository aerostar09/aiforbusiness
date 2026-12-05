/* AM∞ Summit Cards — phone-only scanner. The app never sends messages or uploads photos. */
import { parseCard, normalizePhone, formatPhoneDisplay } from "./parser.js";
import {
  DEMOS, TEMPLATES, DEFAULT_LINK, DEFAULT_SUBJECT,
  render as renderMsg, whatsappUrl, mailtoUrl, toCsv, nowIst, todayIst, newId,
} from "./messages.js";
import { load, save, findDuplicate, exportJson, parseBackup, emptyData } from "./store.js";
import { startOcrLoad, scanImage, onProgress } from "./ocr.js";
import {
  compressCardPhoto, savePhotoRecord, getPhotoMap, getPhotoRecord, deletePhoto,
  keepOnlyPhotos, requestPersistentStorage, storageInfo, formatBytes, thumbBlob, photoBlob,
} from "./photos.js";
import { buildXlsx, buildPhotosZip } from "./export-files.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

let data = load();
let tab = "scan";
let draft = null; // in-memory only: { card, previewUrl, file? }
let previewUrl = null;
let query = "";
let filterDemos = [];
let pendingOnly = false;
let toastTimer = 0;
let editingId = null;
let listGen = 0;
const thumbUrls = new Map(); // contact id -> object URL

function persist() { save(data); }

function toast(msg) {
  let t = $(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 2800);
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function revokePreview() {
  if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
}

function revokeThumb(id) {
  const u = thumbUrls.get(id);
  if (u) { URL.revokeObjectURL(u); thumbUrls.delete(id); }
}

function urlForThumb(id, rec) {
  const blob = thumbBlob(rec);
  if (!blob) return "";
  if (!thumbUrls.has(id)) thumbUrls.set(id, URL.createObjectURL(blob));
  return thumbUrls.get(id);
}

/* ---------------- OCR warmup + SW + persist ---------------- */
onProgress((m) => {
  const el = $("#ocrStatus");
  if (!el) return;
  if (m.status === "recognizing text") {
    el.className = "ocr-status busy";
    el.textContent = `Reading card… ${Math.round((m.progress || 0) * 100)}%`;
  } else if (m.status) {
    el.className = "ocr-status busy";
    el.textContent = `Preparing OCR… ${m.status}`;
  }
});

startOcrLoad()
  .then(() => {
    const el = $("#ocrStatus");
    el.className = "ocr-status ready";
    el.textContent = "OCR ready on this phone · photos stay on this phone";
  })
  .catch((e) => {
    const el = $("#ocrStatus");
    el.className = "ocr-status";
    el.textContent = "OCR failed to load. Check the network on first open, then retry.";
    console.error(e);
  });

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
}

requestPersistentStorage().catch(() => {});

/* ---------------- banners ---------------- */
function refreshBanners() {
  const needExport = data.contacts.length > 0 && data.settings.lastExportDate !== todayIst();
  $("#exportBanner").classList.toggle("hidden", !needExport || sessionStorage.getItem("hideExportBanner") === "1");
  const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
  if (standalone || localStorage.getItem("hideA2hs") === "1") {
    $("#a2hsBanner").classList.add("hidden");
  } else {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    $("#a2hsText").textContent = ios
      ? "Add to Home Screen: Safari Share button → Add to Home Screen. App lo open cheste faster."
      : "Add to Home Screen: browser menu (⋮) → Add to Home screen. App la open avutundi.";
    $("#a2hsBanner").classList.remove("hidden");
  }
}
$("#dismissExport").addEventListener("click", () => {
  sessionStorage.setItem("hideExportBanner", "1");
  $("#exportBanner").classList.add("hidden");
});
$("#dismissA2hs").addEventListener("click", () => {
  localStorage.setItem("hideA2hs", "1");
  $("#a2hsBanner").classList.add("hidden");
});

/* ---------------- tabs ---------------- */
$$(".nav button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
function showTab(name) {
  tab = name;
  $$(".nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  ["scan", "list", "export"].forEach((t) => $(`#view-${t}`).classList.toggle("hidden", t !== name));
  if (name === "scan") renderScan();
  if (name === "list") renderList();
  if (name === "export") renderExport();
  refreshBanners();
}

/* ---------------- SCAN ---------------- */
function renderScan() {
  const root = $("#view-scan");
  const c = draft && draft.card;
  root.innerHTML = `
    <p class="privacy">Card photo is read and saved on this phone only. Nothing is uploaded.</p>
    <div class="btn primary scan-btn" style="position:relative">
      📷 Scan card (opens camera)
      <input id="camInput" type="file" accept="image/*" capture="environment" aria-label="Scan card">
    </div>
    <div class="row" style="margin-top:8px">
      <label class="btn ghost small" style="position:relative">Gallery
        <input id="galInput" type="file" accept="image/*" style="position:absolute;inset:0;opacity:0">
      </label>
      <button type="button" class="btn ghost small" id="manualBtn">✍️ Add manually</button>
    </div>
    <div id="scanForm"></div>
  `;
  $("#camInput").addEventListener("change", (e) => onFile(e.target.files && e.target.files[0]));
  $("#galInput").addEventListener("change", (e) => onFile(e.target.files && e.target.files[0]));
  $("#manualBtn").addEventListener("click", () => {
    revokePreview();
    draft = { card: parseCard([]), previewUrl: null, file: null };
    paintForm();
  });
  if (c) paintForm();
}

async function onFile(file) {
  if (!file) return;
  revokePreview();
  previewUrl = URL.createObjectURL(file);
  draft = { card: parseCard([]), previewUrl, file, pending: true };
  paintForm();
  try {
    const { card, confidence } = await scanImage(file);
    card._confidence = confidence;
    draft = { card, previewUrl, file };
    paintForm();
  } catch (err) {
    draft = { card: Object.assign(parseCard([]), { warnings: ["Could not read this photo – type the details."] }), previewUrl, file };
    paintForm();
    toast("Reading failed. Type the details.");
    console.error(err);
  } finally {
    const cam = $("#camInput"), gal = $("#galInput");
    if (cam) cam.value = "";
    if (gal) gal.value = "";
  }
}

function paintForm() {
  const holder = $("#scanForm");
  if (!holder || !draft) return;
  const c = draft.card;
  const busy = draft.pending;
  holder.innerHTML = `
    ${draft.previewUrl ? `<img class="preview" alt="Card preview (will be saved on this phone)" src="${draft.previewUrl}">` : ""}
    ${draft.previewUrl ? `<p class="muted">This photo will be saved on this phone only.</p>` : ""}
    ${busy ? `<p class="muted">Reading the card on this phone…</p>` : ""}
    ${(c.warnings || []).map((w) => `<div class="warn">${esc(w)}</div>`).join("")}
    ${c._confidence ? `<p class="muted">OCR confidence ${Math.round(c._confidence)}% — please check the fields.</p>` : ""}
    <h2>Check &amp; edit</h2>
    ${field("Name", "f-name", c.name)}
    ${field("Role", "f-role", c.role)}
    ${field("Company", "f-company", c.company)}
    ${field("Phone (WhatsApp, +91 auto)", "f-phone", formatPhoneDisplay(c.phone) || c.phone)}
    ${field("Other phone(s)", "f-phone2", c.phone2)}
    ${field("Email", "f-email", c.email)}
    ${field("Website", "f-website", c.website)}
    <div class="field" style="margin:10px 0">
      <span style="font-size:.8rem;font-weight:650;color:var(--muted)">Which demo did they like?</span>
      <div class="chips" id="demoChips">${DEMOS.map((d) => `<button type="button" class="chip" data-demo="${esc(d)}">${esc(d)}</button>`).join("")}</div>
    </div>
    ${field("Notes", "f-notes", c.notes || "", true)}
    <div id="dupWarn"></div>
    ${c.rawText ? `<details class="raw"><summary>What the OCR read (raw)</summary><pre>${esc(c.rawText)}</pre></details>` : ""}
    <div class="row" style="margin-top:12px">
      <button type="button" class="btn primary" id="saveBtn" ${busy ? "disabled" : ""}>💾 Save contact</button>
      <button type="button" class="btn ghost" id="discardBtn">✖️ Discard</button>
    </div>
  `;
  $$("#demoChips .chip").forEach((b) => b.addEventListener("click", () => b.classList.toggle("on")));
  $("#saveBtn").addEventListener("click", saveDraft);
  $("#discardBtn").addEventListener("click", () => {
    draft = null; revokePreview(); renderScan();
  });
  ["f-phone", "f-email"].forEach((id) => $(`#${id}`).addEventListener("input", showDup));
  showDup();
}

function field(label, id, value, area = false) {
  if (area) return `<label class="field">${esc(label)}<textarea id="${id}" placeholder="e.g. owns 3 clinics, wants Telugu voice, call Tue">${esc(value)}</textarea></label>`;
  return `<label class="field">${esc(label)}<input id="${id}" value="${esc(value)}"></label>`;
}

function showDup() {
  const box = $("#dupWarn");
  if (!box) return;
  const phone = normalizePhone($("#f-phone").value)[0];
  const email = $("#f-email").value.trim();
  const dup = findDuplicate(data, phone, email);
  if (dup) box.innerHTML = `<div class="warn">Already saved: ${esc(dup.name)} (${esc(dup.company)}). Saving adds another entry.</div>`;
  else box.innerHTML = "";
}

async function saveDraft() {
  const f = {
    name: $("#f-name").value.trim(),
    role: $("#f-role").value.trim(),
    company: $("#f-company").value.trim(),
    phone: normalizePhone($("#f-phone").value)[0],
    phone2: $("#f-phone2").value.trim(),
    email: $("#f-email").value.trim().toLowerCase(),
    website: $("#f-website").value.trim(),
    demos: $$("#demoChips .chip.on").map((b) => b.dataset.demo),
    notes: $("#f-notes").value.trim(),
  };
  if ($("#f-phone").value.trim() && !f.phone) {
    toast("Phone not understood – use a 10-digit mobile or +91…");
    return;
  }
  if (!f.name && !f.phone && !f.email) {
    toast("Add at least a name, phone or email.");
    return;
  }
  const [_, isMob] = normalizePhone($("#f-phone").value);
  if (f.phone && !isMob) toast("This looks like a landline – WhatsApp may not work.");
  const btn = $("#saveBtn");
  if (btn) btn.disabled = true;
  const id = newId();
  const file = draft && draft.file;
  data.contacts.unshift({
    id,
    saved_at: nowIst(),
    ...f,
    followed_up: false,
  });
  persist();
  let photoOk = !file;
  if (file) {
    try {
      const rec = await compressCardPhoto(file);
      await savePhotoRecord(id, rec);
      photoOk = true;
    } catch (err) {
      console.error(err);
      photoOk = false;
    }
  }
  requestPersistentStorage().catch(() => {});
  draft = null;
  revokePreview();
  toast(photoOk ? `Saved ${f.name || "contact"} ✅ photo kept on this phone` : `Saved ${f.name || "contact"} — photo could not be stored`);
  renderScan();
}

/* ---------------- LIST ---------------- */
async function renderList() {
  const gen = ++listGen;
  const root = $("#view-list");
  const list = data.contacts.filter((c) => {
    const hay = [c.name, c.company, c.role, c.notes, c.email, c.phone].join(" ").toLowerCase();
    if (query && !hay.includes(query.toLowerCase())) return false;
    if (filterDemos.length && !filterDemos.some((d) => (c.demos || []).includes(d))) return false;
    if (pendingOnly && c.followed_up) return false;
    return true;
  });
  const tplName = data.settings.templateName || "English";
  const template = (data.settings.templates && data.settings.templates[tplName]) || TEMPLATES.English;
  const link = data.settings.link || DEFAULT_LINK;
  const subject = data.settings.subject || DEFAULT_SUBJECT;

  root.innerHTML = `
    <p class="muted">${data.contacts.length} contacts · template: ${esc(tplName)} · messages are drafts only — you press Send.</p>
    <input class="search" id="search" placeholder="Search name, company, notes…" value="${esc(query)}">
    <div class="filters">
      ${DEMOS.map((d) => `<button type="button" class="chip ${filterDemos.includes(d) ? "on" : ""}" data-demo="${esc(d)}">${esc(d)}</button>`).join("")}
      <label><input type="checkbox" id="pendingOnly" ${pendingOnly ? "checked" : ""}> Only not followed-up</label>
    </div>
    <div id="cards"></div>
    ${!data.contacts.length ? `<p class="muted">No contacts yet — go to the Scan tab.</p>` : ""}
    ${data.contacts.length && !list.length ? `<p class="muted">No match.</p>` : ""}
  `;
  $("#search").addEventListener("input", (e) => { query = e.target.value; renderList(); });
  $$(".filters .chip").forEach((b) => b.addEventListener("click", () => {
    const d = b.dataset.demo;
    filterDemos = filterDemos.includes(d) ? filterDemos.filter((x) => x !== d) : filterDemos.concat(d);
    renderList();
  }));
  $("#pendingOnly").addEventListener("change", (e) => { pendingOnly = e.target.checked; renderList(); });

  let photoMap = new Map();
  try { photoMap = await getPhotoMap(list.map((c) => c.id)); } catch (err) { console.error(err); }
  if (gen !== listGen) return;

  const keep = new Set(list.map((c) => c.id));
  for (const id of [...thumbUrls.keys()]) {
    if (!keep.has(id)) revokeThumb(id);
  }

  const box = $("#cards");
  if (!box) return;
  for (const c of list) box.appendChild(contactCard(c, template, link, subject, photoMap.get(c.id)));
}

function contactCard(c, template, link, subject, rec) {
  const el = document.createElement("article");
  el.className = "card";
  el.dataset.id = c.id;
  if (rec) el.dataset.hasPhoto = "1";
  const msg = renderMsg(template, c, link);
  const wa = c.phone ? whatsappUrl(c.phone, msg) : "";
  const em = c.email ? mailtoUrl(c.email, subject, msg) : "";
  const thumb = rec ? urlForThumb(c.id, rec) : "";
  el.innerHTML = `
    <div class="card-head">
      ${thumb ? `<button type="button" class="thumb-btn" aria-label="Open saved card photo"><img class="contact-thumb" alt="Saved card photo" src="${thumb}"></button>` : `<div class="contact-thumb placeholder" aria-hidden="true"></div>`}
      <div>
        <h3>${c.followed_up ? "✅ " : ""}${esc(c.name || "(no name)")} · ${esc(c.company || "")}</h3>
        <div class="meta">${esc(c.role || "")}
📞 ${esc(formatPhoneDisplay(c.phone) || "–")}
✉️ ${esc(c.email || "–")}
🌐 ${esc(c.website || "–")}</div>
      </div>
    </div>
    ${(c.demos || []).map((d) => `<span class="tag">${esc(d)}</span>`).join("")}
    ${c.notes ? `<p class="muted">📝 ${esc(c.notes)}</p>` : ""}
    <label class="field">Message (edit before sending)<textarea class="msg">${esc(msg)}</textarea></label>
    <label class="field">Email subject<input class="subj" value="${esc(subject)}"></label>
    <div class="row">
      ${c.phone ? `<a class="btn wa" target="_blank" rel="noopener" href="${esc(wa)}">WhatsApp</a>` : `<span class="btn off">WhatsApp (no phone)</span>`}
      ${c.email ? `<a class="btn mail" target="_blank" rel="noopener" href="${esc(em)}">Email</a>` : `<span class="btn off">Email (no email)</span>`}
    </div>
    <p class="muted">Opens a draft in your app. Nothing is sent until you press Send.</p>
    <label><input type="checkbox" class="fu" ${c.followed_up ? "checked" : ""}> Followed up</label>
    <div class="row" style="margin-top:8px">
      <button type="button" class="btn ghost small edit">✏️ Edit</button>
      <button type="button" class="btn danger small del">🗑️ Delete</button>
    </div>
    <div class="edit-panel hidden"></div>
  `;
  const msgEl = $(".msg", el);
  const subjEl = $(".subj", el);
  const waA = $("a.wa", el);
  const mailA = $("a.mail", el);
  const syncLinks = () => {
    if (waA) waA.href = whatsappUrl(c.phone, msgEl.value);
    if (mailA) mailA.href = mailtoUrl(c.email, subjEl.value, msgEl.value);
  };
  msgEl.addEventListener("input", syncLinks);
  subjEl.addEventListener("input", syncLinks);
  $(".fu", el).addEventListener("change", (e) => {
    c.followed_up = e.target.checked;
    persist();
    renderList();
  });
  const thumbBtn = $(".thumb-btn", el);
  if (thumbBtn) {
    thumbBtn.addEventListener("click", () => openPhotoViewer(c.id, c.name || "card photo"));
  }
  $(".del", el).addEventListener("click", async () => {
    if (!confirm(`Delete ${c.name || "this contact"}? This also deletes the saved photo and cannot be undone.`)) return;
    data.contacts = data.contacts.filter((x) => x.id !== c.id);
    persist();
    try { await deletePhoto(c.id); } catch (err) { console.error(err); }
    revokeThumb(c.id);
    toast("Deleted");
    renderList();
  });
  $(".edit", el).addEventListener("click", () => openEdit(el, c));
  return el;
}

function openPhotoViewer(id, label) {
  let overlay = $("#photoViewer");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "photoViewer";
    overlay.className = "photo-viewer hidden";
    overlay.innerHTML = `
      <div class="photo-viewer-inner">
        <button type="button" class="btn ghost small photo-close">Close</button>
        <img class="photo-full" alt="">
      </div>
    `;
    document.body.appendChild(overlay);
    const close = () => {
      overlay.classList.add("hidden");
      const img = $(".photo-full", overlay);
      if (img && img.dataset.url) {
        URL.revokeObjectURL(img.dataset.url);
        img.dataset.url = "";
        img.removeAttribute("src");
      }
    };
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
    $(".photo-close", overlay).addEventListener("click", close);
  }
  const img = $(".photo-full", overlay);
  if (img.dataset.url) { URL.revokeObjectURL(img.dataset.url); img.dataset.url = ""; }
  img.alt = label;
  overlay.classList.remove("hidden");
  getPhotoRecord(id).then((rec) => {
    const blob = photoBlob(rec) || thumbBlob(rec);
    if (!blob) { toast("No photo saved for this contact"); overlay.classList.add("hidden"); return; }
    const url = URL.createObjectURL(blob);
    img.dataset.url = url;
    img.src = url;
  }).catch((err) => {
    console.error(err);
    toast("Could not open the photo");
    overlay.classList.add("hidden");
  });
}

function openEdit(cardEl, c) {
  const panel = $(".edit-panel", cardEl);
  const shown = !panel.classList.contains("hidden") && editingId === c.id;
  $$(".edit-panel").forEach((p) => { p.classList.add("hidden"); p.innerHTML = ""; });
  if (shown) { editingId = null; return; }
  editingId = c.id;
  panel.classList.remove("hidden");
  panel.innerHTML = `
    ${field("Name", "e-name", c.name)}
    ${field("Role", "e-role", c.role)}
    ${field("Company", "e-company", c.company)}
    ${field("Phone", "e-phone", formatPhoneDisplay(c.phone) || c.phone)}
    ${field("Other phone(s)", "e-phone2", c.phone2 || "")}
    ${field("Email", "e-email", c.email)}
    ${field("Website", "e-website", c.website)}
    <div class="chips" id="e-demos">${DEMOS.map((d) => `<button type="button" class="chip ${(c.demos||[]).includes(d)?"on":""}" data-demo="${esc(d)}">${esc(d)}</button>`).join("")}</div>
    ${field("Notes", "e-notes", c.notes, true)}
    <button type="button" class="btn primary" id="e-save">Save changes</button>
  `;
  $$("#e-demos .chip", panel).forEach((b) => b.addEventListener("click", () => b.classList.toggle("on")));
  $("#e-save", panel).addEventListener("click", () => {
    const phone = normalizePhone($("#e-phone", panel).value);
    if ($("#e-phone", panel).value.trim() && !phone[0]) { toast("Phone not understood"); return; }
    Object.assign(c, {
      name: $("#e-name", panel).value.trim(),
      role: $("#e-role", panel).value.trim(),
      company: $("#e-company", panel).value.trim(),
      phone: phone[0],
      phone2: $("#e-phone2", panel).value.trim(),
      email: $("#e-email", panel).value.trim().toLowerCase(),
      website: $("#e-website", panel).value.trim(),
      demos: $$("#e-demos .chip.on", panel).map((b) => b.dataset.demo),
      notes: $("#e-notes", panel).value.trim(),
    });
    persist();
    editingId = null;
    toast("Updated");
    renderList();
  });
}

/* ---------------- EXPORT ---------------- */
async function renderExport() {
  const root = $("#view-export");
  const s = data.settings;
  const tname = s.templateName || "English";
  const ttext = (s.templates && s.templates[tname]) || TEMPLATES[tname];
  root.innerHTML = `
    <p class="privacy">Everything stays on this phone. If you clear the browser data, contacts and photos are gone — export often.</p>
    <button type="button" class="btn primary" id="dlXlsx">⬇️ Excel (.xlsx) with photos</button>
    <div class="row" style="margin-top:8px">
      <button type="button" class="btn ghost" id="dlZip">Photos ZIP</button>
      <button type="button" class="btn ghost" id="dlCsv">CSV (no photos)</button>
    </div>
    <div class="row" style="margin-top:8px">
      <button type="button" class="btn ghost" id="dlJson">JSON backup (no photos)</button>
      <label class="btn ghost" style="position:relative">Restore JSON
        <input id="restore" type="file" accept="application/json,.json" style="position:absolute;inset:0;opacity:0">
      </label>
    </div>
    <p class="muted">Last export: ${esc(s.lastExportDate || "never")}. ${data.contacts.length} contacts on this phone. JSON does not include card photos — use Excel or Photos ZIP to keep them.</p>
    <div id="storageBox" class="storage">
      <p id="storageLine">Checking storage…</p>
      <p id="storageWarn" class="warn hidden">Storage is almost full. Export Excel or Photos ZIP now, or the browser may delete this data.</p>
    </div>
    <hr>
    <h2>Message template</h2>
    <div class="chips" id="tplChips">
      ${Object.keys(s.templates || TEMPLATES).map((n) => `<button type="button" class="chip ${n===tname?"on":""}" data-t="${esc(n)}">${esc(n)}</button>`).join("")}
    </div>
    <label class="field">Template text ({name} {first_name} {company} {demo} {link})
      <textarea id="tplText" style="min-height:140px">${esc(ttext)}</textarea>
    </label>
    <label class="field">Link used for {link}<input id="tplLink" value="${esc(s.link || DEFAULT_LINK)}"></label>
    <label class="field">Email subject<input id="tplSubj" value="${esc(s.subject || DEFAULT_SUBJECT)}"></label>
    <button type="button" class="btn primary" id="saveTpl">Save template settings</button>
    <hr>
    <h2>Add to Home Screen</h2>
    <p class="muted">iPhone: Safari lo ee page open chesi, Share → Add to Home Screen.<br>
    Android: Chrome menu (⋮) → Add to Home screen / Install app.</p>
  `;
  $$("#tplChips .chip").forEach((b) => b.addEventListener("click", () => {
    $$("#tplChips .chip").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    data.settings.templateName = b.dataset.t;
    $("#tplText").value = (data.settings.templates || TEMPLATES)[b.dataset.t] || "";
  }));
  $("#saveTpl").addEventListener("click", () => {
    const name = $("#tplChips .chip.on").dataset.t;
    data.settings.templates = { ...(data.settings.templates || {}), [name]: $("#tplText").value };
    data.settings.templateName = name;
    data.settings.link = $("#tplLink").value.trim() || DEFAULT_LINK;
    data.settings.subject = $("#tplSubj").value;
    persist();
    toast("Template saved");
  });
  $("#dlXlsx").addEventListener("click", () => exportXlsx());
  $("#dlZip").addEventListener("click", () => exportZip());
  $("#dlCsv").addEventListener("click", () => {
    downloadBlob(new Blob([toCsv(data.contacts)], { type: "text/csv;charset=utf-8" }), `summit_contacts_${todayIst()}.csv`);
    markExported();
  });
  $("#dlJson").addEventListener("click", () => {
    downloadBlob(new Blob([exportJson(data)], { type: "application/json" }), `summit_contacts_backup_${todayIst()}.json`);
    markExported();
  });
  $("#restore").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const next = parseBackup(await file.text());
      if (!confirm(`Restore ${next.contacts.length} contacts from this backup? This replaces the contacts on the phone now. JSON has no photos; a photo stays only if that same contact was already saved on this phone.`)) return;
      data = next;
      persist();
      try { await keepOnlyPhotos(data.contacts.map((c) => c.id)); } catch (err) { console.error(err); }
      toast("Backup restored");
      renderExport();
    } catch (err) {
      toast(err.message || "Could not read that file");
    }
  });
  paintStorage();
}

async function paintStorage() {
  const line = $("#storageLine");
  const warn = $("#storageWarn");
  if (!line) return;
  try {
    const info = await storageInfo();
    if ($("#storageLine") !== line) return;
    const used = info.quota > 0
      ? `${formatBytes(info.usage)} used of about ${formatBytes(info.quota)}`
      : `${formatBytes(info.photosBytes)} of card photos`;
    const persistBit = info.persisted === true
      ? "Browser will try to keep this data."
      : info.persisted === false
        ? "Browser may clear this if the phone is short on space — export daily."
        : "Export daily so you have a copy off this phone.";
    line.textContent = `Storage: ${used}. Photos: ${formatBytes(info.photosBytes)}. ${persistBit}`;
    warn.classList.toggle("hidden", !info.nearLimit);
  } catch (err) {
    console.error(err);
    line.textContent = "Could not read storage use. Export daily so you have a copy off this phone.";
  }
}

async function exportXlsx() {
  try {
    toast("Building Excel…");
    const photoMap = await getPhotoMap(data.contacts.map((c) => c.id));
    const blob = await buildXlsx(data.contacts, photoMap);
    downloadBlob(blob, `summit_contacts_${todayIst()}.xlsx`);
    markExported();
  } catch (err) {
    console.error(err);
    toast(err.message || "Could not build the Excel file");
  }
}

async function exportZip() {
  try {
    toast("Building ZIP…");
    const photoMap = await getPhotoMap(data.contacts.map((c) => c.id));
    const { blob, photoCount } = await buildPhotosZip(data.contacts, photoMap);
    downloadBlob(blob, `summit_photos_${todayIst()}.zip`);
    markExported();
    toast(`Downloaded ZIP — ${photoCount} photos`);
  } catch (err) {
    console.error(err);
    toast(err.message || "Could not build the ZIP file");
  }
}

function markExported() {
  data.settings.lastExportDate = todayIst();
  persist();
  sessionStorage.removeItem("hideExportBanner");
  refreshBanners();
  toast("Downloaded — keep a copy off this phone");
}

function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

showTab("scan");
refreshBanners();
