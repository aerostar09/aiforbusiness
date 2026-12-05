/* Shared helpers for the Priya demo pages. All data comes from data/demo-data.js (SAMPLE / DEMO DATA). */
const P = (typeof window !== "undefined" && window.PRIYA_DEMO) || (typeof globalThis !== "undefined" && globalThis.PRIYA_DEMO);
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const STATUS = {new: "New", called_back: "Called back", booked: "Booked", no_answer: "No answer", opted_out: "Opted out"};
const LANG = {te: "Telugu", hi: "Hindi", en: "English"};
const OPEN = ["new", "no_answer"];
const clinic = slug => P.clinics.find(c => c.slug === slug);
function priyaVisitorNow() {
  if (typeof window !== "undefined" && window.__PRIYA_NOW) return new Date(window.__PRIYA_NOW);
  if (typeof globalThis !== "undefined" && globalThis.__PRIYA_NOW) return new Date(globalThis.__PRIYA_NOW);
  return new Date();
}
function priyaIstParts(now) {
  const d = now instanceof Date ? now : (now ? new Date(now) : priyaVisitorNow());
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short"
  }).formatToParts(d);
  const get = (t) => { const row = parts.find((x) => x.type === t); return row ? row.value : ""; };
  let hour = parseInt(get("hour"), 10);
  if (hour === 24) hour = 0;
  return { year: +get("year"), month: +get("month"), day: +get("day"), hour: hour, minute: +get("minute") };
}
function priyaParseIST(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return new Date(iso);
  return new Date(m[1] + "-" + m[2] + "-" + m[3] + "T" + m[4] + ":" + m[5] + ":00+05:30");
}
function priyaShiftToToday(ts, sampleNow, visitorNow) {
  if (typeof PRIYA_ENGINE !== "undefined" && PRIYA_ENGINE.shiftToToday) {
    return PRIYA_ENGINE.shiftToToday(ts, sampleNow, visitorNow || priyaVisitorNow());
  }
  const src = String(ts || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!src || !sampleNow) return ts;
  const sample = priyaIstParts(priyaParseIST(sampleNow));
  const visitor = priyaIstParts(visitorNow || priyaVisitorNow());
  const delta = Math.round((Date.UTC(visitor.year, visitor.month - 1, visitor.day) - Date.UTC(sample.year, sample.month - 1, sample.day)) / 86400000);
  const moved = new Date(Date.UTC(+src[1], +src[2] - 1, +src[3] + delta));
  const pad = (n) => String(n).padStart(2, "0");
  return moved.getUTCFullYear() + "-" + pad(moved.getUTCMonth() + 1) + "-" + pad(moved.getUTCDate()) + "T" + src[4] + ":" + src[5];
}
function priyaTime12(p) {
  return (p.hour % 12 || 12) + ":" + String(p.minute).padStart(2, "0") + " " + (p.hour < 12 ? "AM" : "PM");
}
function hm(ts) {
  const iso = (P && P.now) ? priyaShiftToToday(ts, P.now) : ts;
  return priyaTime12(priyaIstParts(priyaParseIST(iso)));
}
function dayhm(ts) {
  if (P && P.now && typeof PRIYA_ENGINE !== "undefined" && PRIYA_ENGINE.dayhm) {
    return PRIYA_ENGINE.dayhm(ts, P.now, priyaVisitorNow());
  }
  const iso = (P && P.now) ? priyaShiftToToday(ts, P.now) : ts;
  const p = priyaIstParts(priyaParseIST(iso));
  const today = priyaIstParts(priyaVisitorNow());
  const diff = Math.round((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(today.year, today.month - 1, today.day)) / 86400000);
  const time = priyaTime12(p);
  if (diff === 0) return "today " + time;
  if (diff === -1) return "yesterday " + time;
  if (diff === 1) return "tomorrow " + time;
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][p.month - 1];
  const w = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()];
  return w + " " + p.day + " " + mon + ", " + time;
}
if (P && P.now) {
  if (typeof PRIYA_ENGINE !== "undefined" && PRIYA_ENGINE.sampleNowLabel) {
    P.now_label = PRIYA_ENGINE.sampleNowLabel(P.now, priyaVisitorNow());
  } else {
    const p = priyaIstParts(priyaParseIST(priyaShiftToToday(P.now, P.now)));
    const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][p.month - 1];
    const w = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()];
    P.now_label = w + " " + p.day + " " + mon + " " + p.year + ", " + priyaTime12(p) + " IST (sample clock)";
  }
}
const pill = st => `<span class="pill st-${st}">${STATUS[st] || esc(st)}</span>`;
const lang = l => `<span class="lang">${LANG[l] || esc(l)}</span>`;
function chat(turns, alt) {
  return `<div class="chat">${turns.map(([who, text], i) => `<div class="msg ${who}"><small>${who === "agent" ? "Priya (AI)" : "Caller"}</small>${esc(text)}${alt && alt[i] && alt[i] !== text ? `<span class="tr">${esc(alt[i])}</span>` : ""}</div>`).join("")}</div>`;
}
/* Owner-side status edits are kept only in this browser (localStorage) so the demo can be clicked through. */
const KEY = "priya-demo-status-v1";
const edits = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { return {}; } };
function statusOf(t) { const e = edits()[t.id]; return e ? e.status : t.status; }
function setStatus(id, st) { const e = edits(); e[id] = {status: st, at: new Date().toISOString()}; localStorage.setItem(KEY, JSON.stringify(e)); }
function resetEdits() { localStorage.removeItem(KEY); }
if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-sample]").forEach(el => el.textContent = P.label);
  });
}

function priyaSpeak(text, lang) {
  if (!window.speechSynthesis || !text) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang === "hi" ? "hi-IN" : lang === "en" ? "en-IN" : "te-IN";
  const voices = window.speechSynthesis.getVoices() || [];
  const pref = voices.find(v => v.lang && v.lang.toLowerCase().indexOf(u.lang.toLowerCase().slice(0, 2)) === 0);
  if (pref) u.voice = pref;
  window.speechSynthesis.speak(u);
}
function priyaCanListen() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { priyaShiftToToday, priyaIstParts, priyaParseIST, dayhm, hm, priyaVisitorNow };
}
