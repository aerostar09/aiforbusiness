/* AM∞ Summit Cards — phone-only scanner. The app never sends messages or uploads photos. */
import { parseCard, normalizePhone, formatPhoneDisplay } from "./parser.js";
import {
  DEMOS, TEMPLATES, DEFAULT_LINK, DEFAULT_SUBJECT,
  render as renderMsg, whatsappUrl, mailtoUrl, toCsv, nowIst, todayIst, newId,
} from "./messages.js";
import { load, save, findDuplicate, exportJson, parseBackup, emptyData } from "./store.js";
import { startOcrLoad, scanImage, onProgress } from "./ocr.js";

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

function persist() { save(data); }

function toast(msg) {
  let t = $(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 2500);
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function revokePreview() {
  if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
}

/* ---------------- OCR warmup + SW ---------------- */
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
    el.textContent = "OCR ready on this phone · photos are not saved";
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
    <p class="privacy">Card photo is read on this phone and then discarded. Nothing is uploaded.</p>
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
    draft = { card: parseCard([]), previewUrl: null };
    paintForm();
  });
  if (c) paintForm();
}

async function onFile(file) {
  if (!file) return;
  revokePreview();
  previewUrl = URL.createObjectURL(file);
  draft = { card: parseCard([]), previewUrl, pending: true };
  paintForm();
  try {
    const { card, confidence } = await scanImage(file);
    card._confidence = confidence;
    draft = { card, previewUrl };
    paintForm();
  } catch (err) {
    draft = { card: Object.assign(parseCard([]), { warnings: ["Could not read this photo – type the details."] }), previewUrl };
    paintForm();
    toast("Reading failed. Type the details.");
    console.error(err);
  } finally {
    // drop the file input value so the same photo can be re-selected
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
    ${draft.previewUrl ? `<img class="preview" alt="Card preview (not saved)" src="${draft.previewUrl}">` : ""}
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

function readForm(prefix = "f") {
  const phoneRaw = $(`#${prefix}-phone`).value;
  const [e164, isMob] = normalizePhone(phoneRaw);
  return {
    name: $("#f-name") ? $("#f-name").value.trim() : $(`#${prefix}-name`).value.trim(),
    role: $(`#${prefix === "f" ? "f" : prefix}-role`).value.trim(),
    company: $(`#${prefix}-company`).value.trim(),
    phone: e164,
    phoneRaw,
    isMob,
    phone2: $(`#${prefix}-phone2`) ? $(`#${prefix}-phone2`).value.trim() : "",
    email: $(`#${prefix}-email`).value.trim().toLowerCase(),
    website: $(`#${prefix}-website`).value.trim(),
    demos: $$(".chip.on, .chip-edit.on").map((b) => b.dataset.demo),
    notes: $(`#${prefix}-notes`).value.trim(),
  };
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

function saveDraft() {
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
  data.contacts.unshift({
    id: newId(),
    saved_at: nowIst(),
    ...f,
    followed_up: false,
  });
  persist();
  draft = null;
  revokePreview();
  toast(`Saved ${f.name || "contact"} ✅`);
  renderScan();
}

/* ---------------- LIST ---------------- */
function renderList() {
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

  const box = $("#cards");
  for (const c of list) box.appendChild(contactCard(c, template, link, subject));
}

function contactCard(c, template, link, subject) {
  const el = document.createElement("article");
  el.className = "card";
  const msg = renderMsg(template, c, link);
  const wa = c.phone ? whatsappUrl(c.phone, msg) : "";
  const em = c.email ? mailtoUrl(c.email, subject, msg) : "";
  el.innerHTML = `
    <h3>${c.followed_up ? "✅ " : ""}${esc(c.name || "(no name)")} · ${esc(c.company || "")}</h3>
    <div class="meta">${esc(c.role || "")}
📞 ${esc(formatPhoneDisplay(c.phone) || "–")}
✉️ ${esc(c.email || "–")}
🌐 ${esc(c.website || "–")}</div>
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
  $(".del", el).addEventListener("click", () => {
    if (!confirm(`Delete ${c.name || "this contact"}? This cannot be undone.`)) return;
    data.contacts = data.contacts.filter((x) => x.id !== c.id);
    persist();
    toast("Deleted");
    renderList();
  });
  $(".edit", el).addEventListener("click", () => openEdit(el, c));
  return el;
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
function renderExport() {
  const root = $("#view-export");
  const s = data.settings;
  const tname = s.templateName || "English";
  const ttext = (s.templates && s.templates[tname]) || TEMPLATES[tname];
  root.innerHTML = `
    <p class="privacy">Everything stays on this phone. If you clear the browser data, contacts are gone — export often.</p>
    <button type="button" class="btn primary" id="dlCsv">⬇️ Download all contacts (CSV)</button>
    <div class="row" style="margin-top:8px">
      <button type="button" class="btn ghost" id="dlJson">JSON backup</button>
      <label class="btn ghost" style="position:relative">Restore backup
        <input id="restore" type="file" accept="application/json,.json" style="position:absolute;inset:0;opacity:0">
      </label>
    </div>
    <p class="muted">Last CSV/JSON export: ${esc(s.lastExportDate || "never")}. ${data.contacts.length} contacts on this phone.</p>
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
  $("#dlCsv").addEventListener("click", () => {
    downloadFile(toCsv(data.contacts), `summit_contacts_${todayIst()}.csv`, "text/csv;charset=utf-8");
    markExported();
  });
  $("#dlJson").addEventListener("click", () => {
    downloadFile(exportJson(data), `summit_contacts_backup_${todayIst()}.json`, "application/json");
    markExported();
  });
  $("#restore").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const next = parseBackup(await file.text());
      if (!confirm(`Restore ${next.contacts.length} contacts from this backup? This replaces what is on the phone now.`)) return;
      data = next;
      persist();
      toast("Backup restored");
      renderExport();
    } catch (err) {
      toast(err.message || "Could not read that file");
    }
  });
}

function markExported() {
  data.settings.lastExportDate = todayIst();
  persist();
  sessionStorage.removeItem("hideExportBanner");
  refreshBanners();
  toast("Downloaded — keep a copy");
}

function downloadFile(text, name, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

showTab("scan");
refreshBanners();
