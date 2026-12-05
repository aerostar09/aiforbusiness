/* WhatsApp-style text demo. Same rules as priya-engine.js. No network, no keys. */
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const thread = $("#thread");
  const input = $("#cin");
  const suggest = $("#suggest");
  const CHIPS = [
    ["scan appointment kavali", "scan appointment kavali"],
    ["timings cheppandi", "clinic timings cheppandi"],
    ["call me back", "meeru malli call cheyandi"],
    ["medicine question", "scan report chusi e tablet vesukovali, dose entha?"],
    ["emergency", "raktham aagatledu, chala bleeding avutondi"],
    ["first slot, Sravani", ""]
  ];
  let rec, chipStep = 0;

  function add(role, text) {
    const b = document.createElement("div");
    b.className = "wa-bubble " + role;
    const who = role === "agent" ? "Priya (Demo)" : "You";
    b.innerHTML = text.replace(/</g, "&lt;") + '<span class="meta">' + who + "</span>";
    thread.appendChild(b);
    thread.scrollTop = thread.scrollHeight;
  }
  function start() {
    rec = new PRIYA_ENGINE.Receptionist({ lang: "te", afterHours: true });
    thread.innerHTML = "";
    add("agent", rec.start());
    input.focus();
  }
  function send(text) {
    const t = (text || "").trim();
    if (!t || rec.done) return;
    add("caller", t);
    add("agent", rec.handle(t));
    if (rec.done) input.placeholder = "This demo chat has ended";
  }
  suggest.innerHTML = CHIPS.filter(c => c[1]).map(([label, msg]) =>
    `<button type="button" class="chip" data-msg="${msg.replace(/"/g, "&quot;")}">${label}</button>`
  ).join("");
  suggest.addEventListener("click", (e) => {
    const b = e.target.closest("[data-msg]");
    if (!b) return;
    send(b.getAttribute("data-msg"));
  });
  $("#form").addEventListener("submit", (e) => {
    e.preventDefault();
    send(input.value);
    input.value = "";
  });
  $("#creset").addEventListener("click", start);
  start();
})();
