/** Contact fields live in localStorage on this phone. Card photos are in IndexedDB (see photos.js). */
import { TEMPLATES, DEFAULT_LINK, DEFAULT_SUBJECT } from "./messages.js";

const KEY = "am-summit-cards-v1";

export function emptyData() {
  return {
    version: 1,
    settings: {
      templates: { ...TEMPLATES },
      templateName: "English",
      link: DEFAULT_LINK,
      subject: DEFAULT_SUBJECT,
      lastExportDate: "",
    },
    contacts: [],
  };
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyData();
    const data = JSON.parse(raw);
    if (!Array.isArray(data.contacts)) data.contacts = [];
    data.settings = { ...emptyData().settings, ...(data.settings || {}) };
    data.settings.templates = { ...TEMPLATES, ...(data.settings.templates || {}) };
    return data;
  } catch {
    return emptyData();
  }
}

export function save(data) {
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function findDuplicate(data, phone, email, exceptId) {
  const em = (email || "").toLowerCase();
  return data.contacts.find((c) => {
    if (exceptId && c.id === exceptId) return false;
    if (phone && c.phone && c.phone === phone) return true;
    if (em && c.email && c.email.toLowerCase() === em) return true;
    return false;
  }) || null;
}

export function exportJson(data) {
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), settings: data.settings, contacts: data.contacts }, null, 2);
}

export function parseBackup(text) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.contacts)) throw new Error("This file is not a Summit Cards backup.");
  const out = emptyData();
  out.settings = { ...out.settings, ...(data.settings || {}) };
  out.settings.templates = { ...TEMPLATES, ...(out.settings.templates || {}) };
  out.contacts = data.contacts.map(normalizeContact).filter(Boolean);
  return out;
}

function normalizeContact(c) {
  if (!c || typeof c !== "object") return null;
  return {
    id: String(c.id || ""),
    saved_at: String(c.saved_at || ""),
    name: String(c.name || ""),
    role: String(c.role || ""),
    company: String(c.company || ""),
    phone: String(c.phone || ""),
    phone2: String(c.phone2 || ""),
    email: String(c.email || ""),
    website: String(c.website || ""),
    demos: Array.isArray(c.demos) ? c.demos.map(String) : [],
    notes: String(c.notes || ""),
    followed_up: Boolean(c.followed_up),
  };
}
