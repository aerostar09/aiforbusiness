/* Clinic owner dashboard: callback-proof list of every missed / after-hours call. SAMPLE DATA. */
const live = P.clinics.filter(c => P.tickets.some(t => t.clinic === c.slug));
let cur = new URLSearchParams(location.search).get("c") || live[0].slug;
let filter = "all";
const sel = $("#clinicSel");
sel.innerHTML = live.map(c => `<option value="${c.slug}">${esc(c.name)}</option>`).join("");
sel.onchange = () => { cur = sel.value; filter = "all"; history.replaceState(null, "", "?c=" + cur); render(); };

function ticketCard(t) {
  const st = statusOf(t);
  const em = t.outcome === "emergency_redirect";
  const appt = t.appointment ? `<div class="small" style="margin-top:4px">📅 ${esc(t.appointment.start ? dayhm(t.appointment.start) : t.appointment.when)} · ${esc(t.appointment.service)} · ${esc(t.appointment.name)}</div>` : "";
  const acts = st === "opted_out" ? `<div class="small mute acts">🔒 Caller asked not to be called. No callback.</div>` :
    `<div class="row acts">${["called_back", "booked", "no_answer"].filter(s => s !== st).map(s => `<button class="btn alt sm" data-id="${t.id}" data-st="${s}">Mark ${STATUS[s].toLowerCase()}</button>`).join("")}</div>`;
  const hist = t.history.map(h => `<li>${dayhm(h.ts)} · ${esc(h.by)}: ${esc(h.note)}</li>`).join("") +
    (st !== t.status ? `<li>Changed in this demo to <b>${STATUS[st]}</b></li>` : "");
  const wa = t.whatsapp.map(w => `<div class="wa">💬 WhatsApp ${esc(w.kind)} (queued, not sent${w.send_at ? ", send at " + dayhm(w.send_at) : ""}): ${esc(w.text)}</div>`).join("");
  return `<div class="card tk s-${st}">
    <div class="hd"><div><span class="when">${dayhm(t.ts)}</span> <span class="mute small">${esc(t.id)}</span><br>
      <span class="small">📞 ${esc(t.caller)}</span> ${t.turns.length > 1 ? lang(t.lang) : ""} ${em ? '<span class="pill st-em">108</span>' : ""}</div>${pill(st)}</div>
    <div class="small mute" style="margin-top:4px">${esc(t.reason)}</div>
    <div style="margin-top:4px">${esc(t.summary)}</div>${appt}${acts}
    <details><summary>Call transcript & history</summary>${chat(t.turns)}<ul class="hist">${hist}</ul>${wa}</details>
  </div>`;
}

function render() {
  const c = clinic(cur);
  $("#cname").textContent = c.name;
  $("#cmeta").textContent = `${c.specialty} · ${c.doctor} · ${c.area} · ${c.phone}`;
  const ts = P.tickets.filter(t => t.clinic === cur);
  $("#window").textContent = `Showing the last 24 hours up to ${P.now_label}.`;
  const sts = ts.map(statusOf);
  const open = sts.filter(s => OPEN.includes(s)).length;
  const k = [["Calls Priya answered", ts.length], ["After-hours captures", ts.filter(t => t.after_hours).length],
    ["Booked by Priya", ts.filter(t => t.outcome === "booked" || t.outcome === "rescheduled").length],
    ["Callbacks open", open, true], ["Emergency → 108", ts.filter(t => t.outcome === "emergency_redirect").length]];
  $("#kpis").innerHTML = k.map(([l, v, hl]) => `<div class="kpi${hl ? " hl" : ""}"><b>${v}</b><span>${l}</span></div>`).join("");
  const by = Object.fromEntries(P.statuses.map(s => [s, sts.filter(x => x === s).length]));
  $("#proof").innerHTML = `<h3>Callback-proof check</h3>
    <div>${ts.length} missed / after-hours calls captured → <b>${ts.length}</b> rows on the callback list. ${open ? `<span class="warn">${open} still need a callback.</span>` : `<span class="ok">Nothing left open.</span>`}</div>
    <div class="row small" style="margin-top:8px">${P.statuses.map(s => `${pill(s)} ${by[s]}`).join(" ")}</div>`;
  const chips = [["all", "All", ts.length], ["open", "Needs callback", open], ...P.statuses.map(s => [s, STATUS[s], by[s]])];
  $("#chips").innerHTML = chips.map(([v, l, n]) => `<button class="chip${filter === v ? " on" : ""}" data-f="${v}">${l} (${n})</button>`).join("");
  const shown = ts.filter(t => filter === "all" || (filter === "open" ? OPEN.includes(statusOf(t)) : statusOf(t) === filter))
    .sort((a, b) => (OPEN.includes(statusOf(b)) - OPEN.includes(statusOf(a))) || b.ts.localeCompare(a.ts));
  $("#list").innerHTML = shown.map(ticketCard).join("") || `<div class="card mute">No calls with this status.</div>`;

  const ap = P.appointments.filter(a => a.clinic === cur);
  $("#appts").innerHTML = `<div class="table-wrap"><table><tr><th>When</th><th>Patient · visit</th><th>Booked by</th></tr>${ap.map(a =>
    `<tr><td>${esc(a.start ? dayhm(a.start) : a.when)}<br>${a.status === "completed" ? '<span class="pill st-opted_out">Visit time passed</span>' : '<span class="pill st-booked">Booked</span>'}</td><td>${esc(a.name)}<br><span class="small mute">${esc(a.service)}</span></td><td class="small">${a.source.startsWith("Priya") ? "🤖 " : ""}${esc(a.source)}</td></tr>`).join("")}</table></div>`;

  const ah = ts.filter(t => t.after_hours);
  $("#ah").innerHTML = `<div class="table-wrap"><table><tr><th>Call</th><th>What happened</th><th>Status</th></tr>${ah.map(t =>
    `<tr><td>${dayhm(t.ts)}<br><span class="small mute">${esc(t.caller)}</span></td><td class="small">${esc(t.summary)}</td><td>${pill(statusOf(t))}</td></tr>`).join("")}</table></div>`;

  const em = ts.filter(t => t.outcome === "emergency_redirect");
  $("#em").innerHTML = em.map(t => `<div class="card" style="border-left:4px solid var(--em)">
    <div class="hd row" style="justify-content:space-between"><b>${dayhm(t.ts)}</b>${pill(statusOf(t))}</div>
    <div class="small">📞 ${esc(t.caller)} ${lang(t.lang)}</div>
    <div style="margin-top:6px">Caller said: <i>“${esc(t.trigger)}”</i></div>
    <div class="small" style="margin-top:6px">Priya: told the caller to call <b>108</b> right away and alerted the clinic team.</div>
    <ul class="hist">${t.history.slice(1).map(h => `<li>${dayhm(h.ts)} · ${esc(h.note)}</li>`).join("") || "<li>Waiting for staff follow-up</li>"}</ul></div>`).join("")
    || `<div class="card mute">No emergency calls in this window.</div>`;
}
document.addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.f) { filter = b.dataset.f; render(); }
  if (b.dataset.st) { setStatus(b.dataset.id, b.dataset.st); render(); }
  if (b.id === "reset") { resetEdits(); render(); }
});
if (live.some(c => c.slug === cur)) sel.value = cur; else cur = sel.value;
render();
