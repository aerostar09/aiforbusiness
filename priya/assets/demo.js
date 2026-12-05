/* Demo page: recorded voice samples with Telugu / Tenglish / English transcripts + engine-generated conversations. */
function recCard(s) {
  const views = [["orig", {te: "తెలుగు", hi: "हिन्दी", en: "English"}[s.lang]]];
  if (s.roman) views.push(["roman", s.lang === "te" ? "Tenglish" : "Hinglish"], ["en", "English"]);
  const alts = s.alt_audio.map(([v, f]) => `<div class="small mute" style="margin-top:6px">Same call, ${esc(v)}:</div><audio controls preload="none" src="${f}"></audio>`).join("");
  return `<div class="card" data-rec="${s.id}">
    <div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(s.title)}</h3>${lang(s.lang)}</div>
    <div class="small mute">Voice: ${esc(s.voice)}</div>
    <audio controls preload="none" src="${s.audio}"></audio>
    ${alts ? `<details><summary>Other voices</summary>${alts}</details>` : ""}
    <details ${s.lang === "te" ? "open" : ""}><summary>Transcript</summary>
      ${views.length > 1 ? `<div class="seg">${views.map(([k, l], i) => `<button data-view="${k}" class="${i ? "" : "on"}">${l}</button>`).join("")}</div>` : ""}
      <div class="tx">${chat(s.turns)}</div></details></div>`;
}
if ($("#recorded")) $("#recorded").innerHTML = P.recorded.map(recCard).join("");
document.addEventListener("click", e => {
  const b = e.target.closest("button[data-view]");
  if (!b) return;
  const card = b.closest("[data-rec]"), s = P.recorded.find(r => r.id === card.dataset.rec);
  card.querySelectorAll(".seg button").forEach(x => x.classList.toggle("on", x === b));
  const v = b.dataset.view;
  const turns = v === "orig" ? s.turns : s.turns.map(([w], i) => [w, s[v][i]]);
  $(".tx", card).innerHTML = chat(turns, v === "orig" ? null : s.turns.map(t => t[1]));
});

const pick = [
  ["Pregnancy: medicine question at night, then booked (Telugu + Tenglish)", t => t.clinic === "sneha-maternity-demo" && t.events.includes("medical_advice_refused") && t.outcome === "booked"],
  ["Scan booking on a Sunday night (Hindi)", t => t.clinic === "sneha-maternity-demo" && t.lang === "hi" && t.outcome === "booked"],
  ["Child fever, parent asks for a dose (Tenglish)", t => t.clinic === "chinnari-kids-demo" && t.events.includes("medical_advice_refused")],
  ["Emergency words at 7:30 AM → 108 + staff alert", t => t.clinic === "chinnari-kids-demo" && t.outcome === "emergency_redirect"],
  ["Not ready to book → callback ticket, staff booked it later", t => t.outcome === "missed_lead" && t.status === "booked"],
];
if ($("#convos")) $("#convos").innerHTML = pick.map(([title, f]) => {
  const t = P.tickets.find(f);
  if (!t) return "";
  const c = clinic(t.clinic);
  return `<div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(title)}</h3>${pill(t.status)}</div>
    <div class="small mute">${esc(c.name)} · ${dayhm(t.ts)} · ${esc(t.reason)}</div>
    <details><summary>Read the conversation</summary>${chat(t.turns)}
    <ul class="hist">${t.history.map(h => `<li>${dayhm(h.ts)} · ${esc(h.by)}: ${esc(h.note)}</li>`).join("")}</ul></details></div>`;
}).join("");
