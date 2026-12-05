import { formatPhoneDisplay, whatsappDigits } from "./parser.js";

export const DEMOS = ["Front Desk", "Tender Analyzer", "MIM Coach"];
export const DEMO_LONG = { "Front Desk": "AI Front Desk", "Tender Analyzer": "Tender Analyzer", "MIM Coach": "MIM Coach" };
export const DEFAULT_LINK = "<link placeholder>";
export const TEMPLATES = {
  English:
    "Hi {first_name}, great meeting you at Invest Telangana Global Summit. " +
    "As discussed, here is AM∞: {link}. Happy to set up a quick 15-min call this week. - Jay, AM∞, +91 98490 47107",
  Tenglish:
    "Hi {first_name} garu, Invest Telangana Global Summit lo meeru kalavadam chala happy ga undi. " +
    "Manam matladinattu, ide AM∞ details: {link}. Ee week lo oka 15-min call set cheddama? - Jay, AM∞, +91 98490 47107",
};
export const DEFAULT_SUBJECT = "Great meeting you at Invest Telangana Global Summit – AM∞";

const TITLE = /^(?:mr|mrs|ms|miss|dr|prof|shri|smt|sri|er|ca|adv)\.?\s+/i;

export function firstName(name) {
  name = (name || "").trim();
  const m = name.match(TITLE);
  let title = "";
  if (m) {
    title = m[0].trim();
    name = name.slice(m[0].length);
  }
  let first = name.split(/\s+/).filter(Boolean)[0] || "";
  if (first && first === first.toUpperCase() && first.length > 1) first = first.charAt(0) + first.slice(1).toLowerCase();
  const t = title.toLowerCase().replace(/\.$/, "");
  if ((t === "dr" || t === "prof") && first) {
    return title.endsWith(".") ? `${title} ${first}` : `${title.replace(/\.$/, "")}. ${first}`;
  }
  return first || "there";
}

export function render(template, contact, link) {
  let demos = contact.demos || [];
  if (typeof demos === "string") demos = demos.split("|").filter(Boolean);
  const demo = demos.map((d) => DEMO_LONG[d] || d).join(", ") || "AM∞";
  const vars = {
    name: contact.name || "there",
    first_name: firstName(contact.name || ""),
    company: contact.company || "",
    demo,
    link: link || DEFAULT_LINK,
  };
  return template.replace(/\{(name|first_name|company|demo|link)\}/g, (_, k) => vars[k]);
}

export function whatsappUrl(phoneE164, text) {
  return `https://wa.me/${whatsappDigits(phoneE164)}?text=${encodeURIComponent(text)}`;
}

export function mailtoUrl(email, subject, body) {
  const crlf = String(body || "").replace(/\n/g, "\r\n");
  return `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(crlf)}`;
}

export const CSV_FIELDS = ["saved_at","name","role","company","phone","phone_display","phone2","email","website","demos","followed_up","notes","id"];

function safe(v) {
  v = v == null ? "" : String(v);
  if (v[0] === "=" || v[0] === "@" || v[0] === "\t" || v[0] === "\r" || (v[0] === "-" && !/^-?\d/.test(v))) v = "'" + v;
  if (/[",\n\r]/.test(v)) v = `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function toCsv(contacts) {
  const rows = [CSV_FIELDS.join(",")];
  for (const c of contacts) {
    const row = {
      ...Object.fromEntries(CSV_FIELDS.map((k) => [k, c[k] ?? ""])),
      phone_display: formatPhoneDisplay(c.phone || ""),
      demos: (c.demos || []).join(", "),
      followed_up: c.followed_up ? "yes" : "",
    };
    rows.push(CSV_FIELDS.map((k) => (k === "phone" ? String(row[k] ?? "") : safe(row[k]))).join(","));
  }
  return "\uFEFF" + rows.join("\r\n") + "\r\n";
}

export function nowIst() {
  const s = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD HH:mm:ss
  return s.slice(0, 16);
}

export function todayIst() {
  return nowIst().slice(0, 10);
}

export function newId() {
  const a = new Uint8Array(5);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}
