/* Recorded-audio + scripted voice demo. No live Sarvam call, no API key, no spend. */
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const log = $("#vlog");
  const input = $("#vin");
  const status = $("#vstatus");
  const orb = $("#orb");
  const micNote = $("#micnote");
  const CHIPS = {
    te: [
      ["scan kavali", "scan appointment kavali"],
      ["timings", "clinic timings cheppandi"],
      ["call back", "meeru malli call cheyandi"],
      ["tablet / dose", "e tablet vesukovali, dose entha?"],
      ["emergency", "raktham aagatledu, chala bleeding avutondi"]
    ],
    hi: [
      ["scan chahiye", "scan appointment chahiye"],
      ["timings", "clinic kab open hai"],
      ["call back", "please call me back"],
      ["dawai / dose", "kaunsi dawai lun, dose kitna?"],
      ["emergency", "khoon ruk nahi raha"]
    ],
    en: [
      ["book a scan", "I would like to book a scan appointment"],
      ["timings", "what are your timings and address"],
      ["call back", "please call me back"],
      ["tablet / dose", "which tablet should I take, what dose?"],
      ["emergency", "heavy bleeding will not stop, is this an emergency"]
    ]
  };
  let lang = "te";
  let rec;
  let listening = false;
  let recognition = null;

  function add(role, text) {
    const d = document.createElement("div");
    d.className = "msg " + role;
    d.innerHTML = "<small>" + (role === "agent" ? "Priya (Demo)" : "You") + "</small>" +
      text.replace(/</g, "&lt;");
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
  }
  function chips() {
    $("#suggest").innerHTML = CHIPS[lang].map(([label, msg]) =>
      `<button type="button" class="chip" data-msg="${msg.replace(/"/g, "&quot;")}">${label}</button>`
    ).join("");
  }
  function start() {
    rec = new PRIYA_ENGINE.Receptionist({ lang: lang, afterHours: true });
    log.innerHTML = "";
    const line = rec.start();
    add("agent", line);
    maybeSpeak(line);
    status.textContent = "After hours at Sneha Maternity (Demo). Speak, type, or tap a chip.";
    orb.classList.remove("live");
  }
  function maybeSpeak(text) {
    if ($("#speakon") && $("#speakon").checked) priyaSpeak(text, rec.lang || lang);
  }
  function send(text) {
    const t = (text || "").trim();
    if (!t || !rec || rec.done) return;
    add("caller", t);
    const reply = rec.handle(t);
    add("agent", reply);
    maybeSpeak(reply);
    if (rec.done) {
      status.textContent = "This scripted demo call has ended. Start again to try another flow.";
      orb.classList.remove("live");
    }
  }
  function langButtons() {
    document.querySelectorAll("[data-lang]").forEach((b) => {
      b.classList.toggle("on", b.getAttribute("data-lang") === lang);
    });
  }

  document.querySelectorAll("[data-lang]").forEach((b) => {
    b.addEventListener("click", () => {
      lang = b.getAttribute("data-lang");
      langButtons();
      chips();
      start();
    });
  });
  $("#suggest").addEventListener("click", (e) => {
    const b = e.target.closest("[data-msg]");
    if (b) send(b.getAttribute("data-msg"));
  });
  $("#vsend").addEventListener("click", () => {
    send(input.value);
    input.value = "";
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      send(input.value);
      input.value = "";
    }
  });
  $("#vreset").addEventListener("click", start);

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    micNote.textContent = "This browser has no speech recognition. Use the chips or type — the demo still works.";
    $("#mic").disabled = true;
  } else {
    micNote.textContent = "Microphone uses this browser's own speech recognition. Nothing is sent to Sarvam.";
    $("#mic").addEventListener("click", () => {
      if (listening) {
        try { recognition.stop(); } catch (e) {}
        return;
      }
      recognition = new SR();
      recognition.lang = lang === "hi" ? "hi-IN" : lang === "en" ? "en-IN" : "te-IN";
      recognition.interimResults = false;
      recognition.onstart = () => {
        listening = true;
        orb.classList.add("live");
        status.textContent = "Listening…";
      };
      recognition.onend = () => {
        listening = false;
        orb.classList.remove("live");
        if (!rec.done) status.textContent = "Tap a chip, type, or use the mic again.";
      };
      recognition.onerror = () => {
        listening = false;
        orb.classList.remove("live");
        status.textContent = "Mic didn't catch that. Tap a chip or type instead.";
      };
      recognition.onresult = (ev) => {
        const said = ev.results[0][0].transcript;
        send(said);
      };
      recognition.start();
    });
  }

  chips();
  start();
})();
