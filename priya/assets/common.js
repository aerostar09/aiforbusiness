/* Shared helpers for the Priya demo pages. All data comes from data/demo-data.js (SAMPLE / DEMO DATA). */
const P = window.PRIYA_DEMO;
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const STATUS = {new: "New", called_back: "Called back", booked: "Booked", no_answer: "No answer", opted_out: "Opted out"};
const LANG = {te: "Telugu", hi: "Hindi", en: "English"};
const OPEN = ["new", "no_answer"];
const clinic = slug => P.clinics.find(c => c.slug === slug);
function hm(ts) {
  const d = new Date(ts + ":00");
  return d.toLocaleTimeString("en-IN", {hour: "numeric", minute: "2-digit", hour12: true});
}
function dayhm(ts) {
  const d = new Date(ts + ":00");
  return d.toLocaleDateString("en-IN", {weekday: "short", day: "numeric", month: "short"}) + ", " + hm(ts);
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
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll("[data-sample]").forEach(el => el.textContent = P.label);
});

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
