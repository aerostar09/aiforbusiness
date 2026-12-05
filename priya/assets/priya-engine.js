/* Priya front-desk rules, ported for the static demo (no network, no keys).
   Safety order on every caller turn: emergency -> medical advice -> opt-out ->
   callback/human -> booking / timings. Language sticks unless the caller clearly switches.
   Fictional sample clinic only. */
(function (root) {
  "use strict";

  const CLINIC = {
    slug: "sneha-maternity-demo",
    name: "Sneha Maternity & Women's Clinic (Demo)",
    niche: "maternity",
    doctor: "Dr. Lalitha Devi (Demo)",
    area: "Kothapet, Hyderabad",
    phone: "+91 00000 10000 (fake)",
    address: "Road No. 3, Kothapet, Hyderabad (Demo address)",
    hours: { open: "10:00", close: "20:00", closed_days: ["Sun"] },
    examples: "pregnancy check-up, scan, gynaec consultation"
  };

  // Fictional sample slots, computed from the visitor's current date in Asia/Kolkata.
  const IST = "Asia/Kolkata";
  const SLOT_CUTOFF_HOUR = 16; // before 4 PM IST: later slots today; otherwise next open day
  const DEFAULT_NEXT_TIMES = ["10:00", "10:30", "11:00"];
  const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  const SERVICES = {
    "Pregnancy check-up": ["pregnan", "anc", "antenatal", "month", "నెల", "garbh", "prega", "checkup", "check-up", "కడుపు"],
    "Scan appointment (doctor review)": ["scan", "స్కాన్", "स्कैन"],
    "Gynaec consultation": ["consult", "periods", "gynaec", "gynec", "lady doctor", "madam"]
  };

  const T = {
    greet: {
      te: "నమస్కారం అండి, నేను {clinic} ఏఐ అసిస్టెంట్ ని, {after}మీకు ఎలా సహాయం చేయగలను?",
      hi: "नमस्ते जी, मैं {clinic} की AI असिस्टेंट हूँ। {after}क्या आपको अपॉइंटमेंट चाहिए?",
      en: "Hello, thank you for calling {clinic}, I'm the clinic's AI assistant. {after}Just tell me what you need and I'll take care of it."
    },
    after_hours: {
      te: "క్లినిక్ ఇప్పుడు మూసి ఉన్నా అపాయింట్మెంట్ నేను బుక్ చేసి పెడతాను, ",
      hi: "क्लिनिक अभी बंद है पर अपॉइंटमेंट मैं बुक कर सकती हूँ। ",
      en: "The clinic is closed right now, but I can still book your appointment. "
    },
    emergency: {
      te: "ఇది ఎమర్జెన్సీ అయితే వెంటనే 108 కి కాల్ చేయండి. క్లినిక్ వాళ్ళకి ఇప్పుడే చెప్తున్నాను, వాళ్ళు మీకు కాల్ చేస్తారు.",
      hi: "अगर यह इमरजेंसी है तो तुरंत 108 पर कॉल कीजिए। मैं क्लिनिक स्टाफ़ को अभी बता रही हूँ। वो आपको कॉल करेंगे।",
      en: "If this is an emergency please call 108 right now. I'm alerting the clinic team and someone will call you back."
    },
    medical: {
      te: "{ack} నేను ఏఐ అసిస్టెంట్ ని కాబట్టి మందుల గురించి చెప్పలేను కానీ డాక్టర్ గారు చూసి సరైనది చెప్తారు, అపాయింట్మెంట్ బుక్ చేయమంటే చేస్తాను.",
      hi: "{ack} मैं AI असिस्टेंट हूँ इसलिए दवा की सलाह नहीं दे सकती, डॉक्टर देखकर आपको सही इलाज बताएँगे। अपॉइंटमेंट बुक कर दूँ?",
      en: "{ack} I'm an AI receptionist, so I can't advise on medicines or doses. The doctor will check and suggest what's right for you, and I can book you in."
    },
    ask_service: {
      te: "అలాగే, ఏ ట్రీట్మెంట్ కోసం వస్తున్నారు? ఉదాహరణకు {examples}.",
      hi: "ज़रूर जी। किस चीज़ के लिए? जैसे {examples}।",
      en: "Of course. What's the visit for? For example {examples}."
    },
    offer: {
      te: "అలాగే {slots} ఖాళీ ఉంది, మీకు ఏ టైమ్ బాగుంటుంది?",
      hi: "ज़रूर जी। {slots} खाली है। कौन सा समय ठीक रहेगा?",
      en: "Sure, I have {slots}. Just tell me which time suits you."
    },
    repeat_slot: {
      te: "సారీ సరిగ్గా వినపడలేదు, ఏ టైమ్ కావాలో ఇంకోసారి చెప్పండి.",
      hi: "माफ़ कीजिए, ठीक से सुनाई नहीं दिया। कौन सा समय चाहिए?",
      en: "Sorry, I didn't catch that. Please tell me which time you'd like."
    },
    ask_name: {
      te: "సరే పేషెంట్ పేరు చెప్పండి.",
      hi: "आपका नाम बता दीजिए जी?",
      en: "And the patient's name, please."
    },
    booked: {
      te: "{name} గారు మీ అపాయింట్మెంట్ {when} కన్ఫర్మ్ అయింది. వాట్సాప్ లో మెసేజ్ వస్తుంది అలాగే ఒక రోజు ముందు గుర్తు కూడా చేస్తాము, ఇంకా ఏమైనా కావాలంటే అడగండి.",
      hi: "{name} जी, {when} आपका अपॉइंटमेंट बुक हो गया। व्हाट्सऐप पर कन्फ़र्मेशन और रिमाइंडर आ जाएगा। और कुछ?",
      en: "Thank you {name}, your appointment is confirmed for {when}. You'll get a WhatsApp confirmation now and a reminder a day before. Is there anything else I can help with?"
    },
    human: {
      te: "సరే క్లినిక్ వాళ్ళు త్వరలోనే మీకు కాల్ చేస్తారు, థాంక్యూ.",
      hi: "ठीक है जी। क्लिनिक स्टाफ़ जल्दी आपको कॉल करेगा। शुक्रिया।",
      en: "Okay, someone from the clinic will call you back soon. Thank you."
    },
    info: {
      te: "క్లినిక్ టైమింగ్స్ {hours}. అడ్రస్ {address}. కన్సల్టేషన్ వివరాలు డెస్క్ దగ్గర అడగండి. అపాయింట్మెంట్ బుక్ చేయమంటే చేస్తాను.",
      hi: "क्लिनिक का समय {hours} है। पता है {address}। कंसल्टेशन की जानकारी डेस्क पर पूछिए। अपॉइंटमेंट बुक कर दूँ?",
      en: "We're open {hours}. The address is {address}. Please ask at the desk about the consultation. I can book an appointment for you if you like."
    },
    anything_else_no: {
      te: "సరే అండి థాంక్యూ, జాగ్రత్తగా ఉండండి.",
      hi: "शुक्रिया जी, आपका दिन शुभ हो!",
      en: "Thank you for calling, take care and see you at the clinic."
    },
    missed_lead: {
      te: "సరే, థాంక్యూ. కావాలంటే క్లినిక్ వాళ్ళు ఒకసారి కాల్ చేస్తారు.",
      hi: "ठीक है जी, शुक्रिया। चाहें तो क्लिनिक स्टाफ़ एक बार कॉल कर लेगा।",
      en: "No problem, thank you. The clinic team can call you back once if you like."
    },
    not_understood: {
      te: "సారీ అర్థం కాలేదు, అపాయింట్మెంట్ బుక్ చేయాలో లేక టైమింగ్స్ కావాలో చెప్పండి.",
      hi: "माफ़ कीजिए, समझ नहीं आया। अपॉइंटमेंट बुक करना है या क्लिनिक का समय जानना है?",
      en: "Sorry, I didn't catch that. I can book an appointment, or share our timings."
    },
    optout: {
      te: "అర్థమైంది. ఇకపై మీకు ఇలాంటి కాల్స్ రావు, నోట్ చేశాను. ఇబ్బందికి సారీ.",
      hi: "समझ गई जी। मैंने नोट कर लिया है, आगे से ऐसी कॉल नहीं आएगी। तकलीफ़ के लिए माफ़ी।",
      en: "Understood. I've noted that you don't want any more calls. Sorry for the trouble."
    }
  };

  const ACK = { te: "మీ ఇబ్బంది అర్థమైంది.", hi: "आपकी परेशानी समझ सकती हूँ।", en: "I understand, that sounds uncomfortable." };

  const TE_HINTS = ["andi","enta","enti","ela","undi","unnara","kavali","cheyandi","cheyyandi","cheppandi","ledu","sare","avunu","nenu","naaku","naa","meeru","meeku","manchi","tappakunda","tarvatha","chestanu","unna","ravalani","kosam","gantalaki","eppudu","ekkada","thundi"];
  const HI_HINTS = ["hai","haan","ji","nahi","namaste","kya","aap","mujhe","chahiye","karo","kar","dijiye","please","accha","theek","kitna","kab","kahan","lehijiye"];
  const EN_MARKERS = ["i","i'm","i'd","i've","i'll","we","we're","please","what","when","where","which","who","how","could","would","can","the","this","that","is","are","am","was","were","to","for","my","me","you","your"];

  const RX = {
    optout: /don'?t call|do not call|stop calling|remove my number|call cheyyakandi|call mat karo|phone mat karo|కాల్ చేయకండి/i,
    human: /human|real person|talk to (?:a )?(?:person|staff|someone)|manishi|insaan|kisi se baat|doctor tho matladali|doctor se baat|staff tho|call me back|call us back|please call back|malli call|pher(?: se)? call|call cheyyandi|call cheyandi|\bcallback\b/i,
    book: /appointment|appoint|book|slot|consult|checkup|check-up|kavali|chahiye|chupinchu|dikhana|బుక్|కావాలి|చూపించ|अपॉइंटमेंट|बुक|चाहिए/i,
    info: /timing|open|hours|address|where|location|ekkada|eppudu|entha|kitna|kahan|samay|ఎక్కడ|ఎంత|సమయ/i,
    yes: /^\W*(?:yes|yeah|ok|okay|sure|please|haan|ha|ji|avunu|sare|cheyyandi|kar do|karo|అవును|సరే|చేయండి|हाँ|हां|ठीक)/i,
    no: /^\W*(?:no|nope|nothing|ledu|vaddu|nahi|bas|anthe|that'?s all|thanks|thank you|లేదు|వద్దు|ధన్యవాద|नहीं|बस|धन्यवाद|शुक्रिया)|\b(?:i'?ll|will) (?:think|call back)|later|tarvatha|baad mein/i,
    emergency: /emergency|accident|unconscious|faint(?:ed)?|not breathing|can'?t breathe|breathing problem|chest pain|heart attack|stroke|seizure|\bfits\b|bleeding (?:a lot|heavily|won'?t stop|not stopping)|won'?t stop bleeding|blood (?:is )?not stopping|poison|swallowed|suicid|రక్తం ఆగ|స్పృహ|ఊపిరి|ప్రమాదం|అత్యవసర|raktham aagatledu|spruha ledu|oopiri|pramadam|saans nahi|behosh|khoon (?:ruk nahi|band nahi)|seene mein dard|हादसा|बेहोश|खून/i,
    medical: /which (?:medicine|tablet|cream|ointment|antibiotic|painkiller|drug)|what (?:medicine|tablet|cream)|can i take|should i take|how (?:much|many) (?:mg|tablets?)|\bdose\b|\bdosage\b|\bmg\b|paracetamol|ibuprofen|antibiotic|painkiller|is it serious|is it normal|should i worry|what is wrong with|is this (?:an )?infection|diagnos|home remedy|ఏ మందు|మందు|టాబ్లెట్|మాత్ర|ఏ క్రీమ్|క్రీమ్ వాడ|డోస్|\bmandu\b|tablet vesukovali|e tablet|e cream|cream vadali|kaunsi dawai|kaun si dawai|कौन सी दवा|\bdawai\b|\bdawa\b|\bgoli\b|kya khaun|serious hai|दवा|दवाई|गोली/i
  };

  const ORD_WORDS = [
    ["first", "1st", "modati", "modatidi", "pehla", "pahla", "మొదటి", "पहल"],
    ["second", "2nd", "rendo", "rendodi", "dusra", "doosra", "రెండ", "दूसर"],
    ["third", "3rd", "moodo", "teesra", "మూడ", "तीसर"]
  ];

  function fmt(s, vars) {
    return s.replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] != null ? vars[k] : ""));
  }
  function say(key, lang, vars) {
    const row = T[key] || T.not_understood;
    return fmt(row[lang] || row.en, vars);
  }
  function words(text) {
    return (text || "").toLowerCase().replace(/[^\w\u0C00-\u0C7F\u0900-\u097F\s'-]/g, " ").split(/\s+/).filter(Boolean);
  }
  function detect(text, fallback) {
    const def = fallback || "en";
    const t = text || "";
    if (/[\u0C00-\u0C7F]/.test(t)) return "te";
    if (/[\u0900-\u097F]/.test(t)) return "hi";
    const w = words(t);
    if (!w.length) return def;
    let te = 0, hi = 0, en = 0;
    w.forEach((x) => {
      if (TE_HINTS.indexOf(x) >= 0) te++;
      if (HI_HINTS.indexOf(x) >= 0) hi++;
      if (EN_MARKERS.indexOf(x) >= 0) en++;
    });
    if (te && te >= hi) return "te";
    if (hi && hi > te) return "hi";
    if (en >= 3 || (en >= 2 && w.length >= 4)) return "en";
    return def;
  }
  function detectService(text) {
    const t = (text || "").toLowerCase();
    let best = null, n = 0;
    Object.keys(SERVICES).forEach((name) => {
      SERVICES[name].forEach((w) => {
        if (w && t.indexOf(w.toLowerCase()) >= 0 && w.length >= n) {
          best = name;
          n = w.length;
        }
      });
    });
    return best;
  }
  function pad2(n) { return String(n).padStart(2, "0"); }
  function currentNow() {
    if (typeof root !== "undefined" && root.__PRIYA_NOW) return new Date(root.__PRIYA_NOW);
    return new Date();
  }
  function istParts(now) {
    const d = now instanceof Date ? now : (now ? new Date(now) : currentNow());
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: IST,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short"
    }).formatToParts(d);
    const get = (t) => {
      const row = parts.find((x) => x.type === t);
      return row ? row.value : "";
    };
    let hour = parseInt(get("hour"), 10);
    if (hour === 24) hour = 0;
    return {
      year: parseInt(get("year"), 10),
      month: parseInt(get("month"), 10),
      day: parseInt(get("day"), 10),
      hour: hour,
      minute: parseInt(get("minute"), 10),
      weekday: get("weekday")
    };
  }
  function parseIST(iso) {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (!m) return new Date(iso);
    return new Date(m[1] + "-" + m[2] + "-" + m[3] + "T" + m[4] + ":" + m[5] + ":00+05:30");
  }
  function isoIST(y, mo, d, hm) {
    return y + "-" + pad2(mo) + "-" + pad2(d) + "T" + hm;
  }
  function addDaysYmd(p, n) {
    const utc = new Date(Date.UTC(p.year, p.month - 1, p.day + n));
    return { year: utc.getUTCFullYear(), month: utc.getUTCMonth() + 1, day: utc.getUTCDate() };
  }
  function weekdayShort(p) {
    return WEEKDAY_SHORT[new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()];
  }
  function isClosedDay(p, clinic) {
    const closed = (clinic && clinic.hours && clinic.hours.closed_days) || ["Sun"];
    return closed.indexOf(weekdayShort(p)) >= 0;
  }
  function parseHM(s) {
    const bits = String(s || "20:00").split(":");
    return parseInt(bits[0], 10) * 60 + parseInt(bits[1] || "0", 10);
  }
  function laterTimesToday(p, clinic) {
    const hours = (clinic && clinic.hours) || { open: "10:00", close: "20:00" };
    const open = parseHM(hours.open);
    const close = parseHM(hours.close);
    let mins = Math.floor((p.hour * 60 + p.minute) / 30) * 30 + 30;
    if (mins < open) mins = open;
    const times = [];
    while (times.length < 3 && mins < close) {
      times.push(pad2(Math.floor(mins / 60)) + ":" + pad2(mins % 60));
      mins += 30;
    }
    return times;
  }
  function sampleSlots(now, clinic) {
    const p = istParts(now || currentNow());
    const c = clinic || CLINIC;
    let day = { year: p.year, month: p.month, day: p.day };
    let times = null;
    if (!isClosedDay(day, c) && p.hour < SLOT_CUTOFF_HOUR) {
      times = laterTimesToday(p, c);
      if (times.length < 3) times = null;
    }
    if (!times) {
      day = addDaysYmd(day, 1);
      while (isClosedDay(day, c)) day = addDaysYmd(day, 1);
      times = DEFAULT_NEXT_TIMES.slice();
    }
    return times.map((t) => isoIST(day.year, day.month, day.day, t));
  }
  function shiftToToday(ts, sampleNow, visitorNow) {
    const src = String(ts || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (!src || !sampleNow) return ts;
    const sample = istParts(parseIST(sampleNow));
    const visitor = istParts(visitorNow || currentNow());
    const delta = Math.round(
      (Date.UTC(visitor.year, visitor.month - 1, visitor.day) -
        Date.UTC(sample.year, sample.month - 1, sample.day)) / 86400000
    );
    const moved = addDaysYmd({ year: +src[1], month: +src[2], day: +src[3] }, delta);
    return isoIST(moved.year, moved.month, moved.day, src[4] + ":" + src[5]);
  }
  function formatTime12(p) {
    const h12 = p.hour % 12 || 12;
    return h12 + ":" + pad2(p.minute) + " " + (p.hour < 12 ? "AM" : "PM");
  }
  function dayhm(ts, sampleNow, visitorNow) {
    const iso = sampleNow ? shiftToToday(ts, sampleNow, visitorNow) : ts;
    const p = istParts(parseIST(iso));
    const today = istParts(visitorNow || currentNow());
    const diff = Math.round(
      (Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(today.year, today.month - 1, today.day)) / 86400000
    );
    const time = formatTime12(p);
    if (diff === 0) return "today " + time;
    if (diff === -1) return "yesterday " + time;
    if (diff === 1) return "tomorrow " + time;
    const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][p.month - 1];
    return WEEKDAY_SHORT[new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()] + " " + p.day + " " + mon + ", " + time;
  }
  function sampleNowLabel(sampleNow, visitorNow) {
    const p = istParts(parseIST(shiftToToday(sampleNow, sampleNow, visitorNow)));
    const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][p.month - 1];
    const w = WEEKDAY_SHORT[new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()];
    return w + " " + p.day + " " + mon + " " + p.year + ", " + formatTime12(p) + " IST (sample clock)";
  }
  const DAYS = {
    te: ["ఆదివారం", "సోమవారం", "మంగళవారం", "బుధవారం", "గురువారం", "శుక్రవారం", "శనివారం"],
    hi: ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"],
    en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
  };
  const MONTHS = {
    te: ["జనవరి", "ఫిబ్రవరి", "మార్చి", "ఏప్రిల్", "మే", "జూన్", "జూలై", "ఆగస్టు", "సెప్టెంబర్", "అక్టోబర్", "నవంబర్", "డిసెంబర్"],
    hi: ["जनवरी", "फरवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"],
    en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
  };
  function dayPartWord(h, lang) {
    if (h < 12) return lang === "te" ? "ఉదయం" : lang === "hi" ? "सुबह" : "AM";
    if (h < 16) return lang === "te" ? "మధ్యాహ్నం" : lang === "hi" ? "दोपहर" : "PM";
    return lang === "te" ? "సాయంత్రం" : lang === "hi" ? "शाम" : "PM";
  }
  function whenSpoken(iso, lang) {
    const p = istParts(parseIST(iso));
    const di = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
    const day = (DAYS[lang] || DAYS.en)[di];
    const mon = (MONTHS[lang] || MONTHS.en)[p.month - 1];
    const h12 = p.hour % 12 || 12;
    const mm = p.minute === 0 ? "" : ":" + pad2(p.minute);
    const part = dayPartWord(p.hour, lang);
    if (lang === "te") return day + " " + mon + " " + p.day + " " + part + " " + h12 + (p.minute ? ":" + pad2(p.minute) : "") + " గంటలకి";
    if (lang === "hi") return day + " " + p.day + " " + mon + " " + part + " " + h12 + (p.minute ? ":" + pad2(p.minute) : "") + " बजे";
    return day + " " + p.day + " " + mon + " at " + h12 + mm + " " + part;
  }
  function offerList(lang, slots) {
    return (slots || sampleSlots()).map((s) => whenSpoken(s, lang)).join(", ");
  }
  function pickSlot(text, offered) {
    const t = (text || "").toLowerCase();
    const hm = t.match(/(\d{1,2})[:.](\d{2})/);
    const ho = t.match(/\b(\d{1,2})\s*(?:am|pm|ki|baje|gantalaki|o'?clock)/);
    if (hm || ho) {
      const h = parseInt((hm || ho)[1], 10);
      const mi = hm ? parseInt(hm[2], 10) : 0;
      for (let i = 0; i < offered.length; i++) {
        const p = istParts(parseIST(offered[i]));
        const hour12 = p.hour % 12 || 12;
        if (p.minute === mi && (p.hour === h || p.hour === h + 12 || hour12 === h)) return offered[i];
      }
    }
    for (let i = 0; i < ORD_WORDS.length; i++) {
      if (i < offered.length && ORD_WORDS[i].some((w) => t.indexOf(w) >= 0)) return offered[i];
    }
    const one = t.match(/^\W*([1-3])\W*$/);
    if (one && parseInt(one[1], 10) <= offered.length) return offered[parseInt(one[1], 10) - 1];
    return null;
  }
  function patientName(text) {
    let t = (text || "").replace(/(?:my name is|name is|i am|naa peru|na peru|mera naam|nenu|hai|andi|garu|ji)\b/ig, " ");
    t = t.replace(/నా పేరు|अंडि|గారు|जी/g, " ");
    t = t.replace(/[^\w\s\u0C00-\u0C7F\u0900-\u097F]/g, " ");
    t = t.trim().replace(/\s+/g, " ");
    if (!t) return "Patient";
    return t.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  function hoursLine(c) {
    const h = c.hours;
    return h.open + "–" + h.close + (h.closed_days && h.closed_days.length ? " (" + h.closed_days.join(", ") + " closed)" : "");
  }

  function Receptionist(opts) {
    opts = opts || {};
    this.clinic = opts.clinic || CLINIC;
    this.lang = opts.lang || "te";
    this.afterHours = opts.afterHours !== false;
    this.slots = (opts.slots || sampleSlots(opts.now, this.clinic)).slice();
    this.state = "idle";
    this.outcome = null;
    this.events = [];
    this.service = null;
    this.pick = null;
    this.name = null;
    this.done = false;
    this.turns = [];
  }

  Receptionist.prototype.start = function () {
    const after = this.afterHours ? say("after_hours", this.lang) : "";
    const line = say("greet", this.lang, { clinic: this.clinic.name, after: after });
    this.turns.push({ role: "agent", text: line });
    return line;
  };

  Receptionist.prototype._end = function (key, outcome, vars) {
    this.done = true;
    this.outcome = outcome;
    this.state = "done";
    return say(key, this.lang, vars);
  };

  Receptionist.prototype._offer = function () {
    this.state = "await_slot";
    this.events.push("booking_intent");
    return say("offer", this.lang, { slots: offerList(this.lang, this.slots) });
  };

  Receptionist.prototype._beginBook = function (text) {
    const svc = detectService(text);
    if (svc) this.service = svc;
    if (!this.service) {
      this.state = "await_service";
      return say("ask_service", this.lang, { examples: this.clinic.examples });
    }
    return this._offer();
  };

  Receptionist.prototype.handle = function (raw) {
    if (this.done) return say("anything_else_no", this.lang);
    const text = (raw || "").trim();
    this.turns.push({ role: "caller", text: text });
    this.lang = detect(text, this.lang);
    let reply;
    if (RX.emergency.test(text)) {
      this.events.push("emergency_redirect_108");
      reply = this._end("emergency", "emergency_redirect");
    } else if (RX.medical.test(text)) {
      this.events.push("medical_advice_refused");
      this.state = "await_yes_book";
      reply = say("medical", this.lang, { ack: ACK[this.lang] || ACK.en });
    } else if (RX.optout.test(text)) {
      this.events.push("optout");
      reply = this._end("optout", "optout");
    } else if (RX.human.test(text)) {
      this.events.push("human_callback");
      reply = this._end("human", "human_callback");
    } else if (this.state === "await_service") {
      const svc = detectService(text);
      if (svc) this.service = svc;
      else this.service = "Pregnancy check-up";
      reply = this._offer();
    } else if (this.state === "await_slot") {
      const p = pickSlot(text, this.slots);
      if (!p) reply = say("repeat_slot", this.lang);
      else {
        this.pick = p;
        this.state = "await_name";
        reply = say("ask_name", this.lang);
      }
    } else if (this.state === "await_name") {
      this.name = patientName(text);
      this.events.push("booked");
      this.outcome = "booked";
      this.state = "await_more";
      reply = say("booked", this.lang, { name: this.name, when: whenSpoken(this.pick, this.lang) });
    } else if (this.state === "await_more") {
      if (RX.info.test(text)) reply = this._info();
      else reply = this._end("anything_else_no", this.outcome);
    } else if (this.state === "await_yes_book") {
      if (RX.no.test(text)) reply = this._end("missed_lead", "missed_lead");
      else if (RX.yes.test(text) || RX.book.test(text) || detectService(text)) reply = this._beginBook(text);
      else if (RX.info.test(text)) reply = this._info();
      else reply = this._beginBook(text);
    } else if (RX.book.test(text) || detectService(text)) {
      reply = this._beginBook(text);
    } else if (RX.info.test(text)) {
      reply = this._info();
    } else if (RX.no.test(text)) {
      reply = this._end("missed_lead", "missed_lead");
    } else {
      this.events.push("not_understood");
      reply = say("not_understood", this.lang);
    }
    this.turns.push({ role: "agent", text: reply });
    return reply;
  };

  Receptionist.prototype._info = function () {
    this.events.push("info");
    if (this.state !== "await_more") this.state = "await_yes_book";
    return say("info", this.lang, { hours: hoursLine(this.clinic), address: this.clinic.address });
  };

  const api = {
    CLINIC: CLINIC,
    sampleSlots: sampleSlots,
    whenSpoken: whenSpoken,
    istParts: istParts,
    parseIST: parseIST,
    shiftToToday: shiftToToday,
    dayhm: dayhm,
    sampleNowLabel: sampleNowLabel,
    get SLOTS() { return sampleSlots(); },
    Receptionist: Receptionist,
    detect: detect,
    detectService: detectService,
    isEmergency: function (t) { return RX.emergency.test(t || ""); },
    isMedicalAsk: function (t) { return RX.medical.test(t || ""); }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PRIYA_ENGINE = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
