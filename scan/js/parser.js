/** Visiting-card field parser. Port of the Python summitcards.parser (no network).
 *  Input: [{text, height}] in reading order. height is the text-box height in px. */

export const EMAIL_RE = /[A-Za-z0-9._%+\-]+\s?@\s?[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/;
export const WEB_RE = /(?:https?:\/\/)?(?:www\.)[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+(?:\/[^\s,;]*)?|(?:https?:\/\/)[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+(?:\/[^\s,;]*)?|\b[A-Za-z0-9\-]{2,}\.(?:com|in|co\.in|org|net|io|ai|co|org\.in|gov\.in|edu|biz|tech|health|care)\b(?:\/[^\s,;]*)?/i;

const ROLE_WORDS = "director|manager|ceo|cto|cfo|coo|cio|ciso|cmo|founder|co-founder|cofounder|head|engineer|officer|consultant|president|vice president|vp|partner|owner|proprietor|chairman|chairperson|managing|md|gm|agm|dgm|lead|executive|associate|analyst|architect|advisor|adviser|secretary|commissioner|superintendent|surgeon|physician|doctor|professor|principal|administrator|specialist|coordinator|supervisor|general manager|sales|marketing|business development|procurement|operations|strategist|scientist|developer|designer|programme|program|chief";
export const ROLE_RE = new RegExp(`\\b(?:${ROLE_WORDS})\\b`, "i");

const COMPANY_WORDS = "pvt|private|ltd|limited|llp|inc|corp|corporation|llc|technologies|technology|solutions|hospital|hospitals|clinic|clinics|labs|laboratories|laboratory|diagnostics|systems|industries|industry|enterprises|group|pharma|pharmaceuticals|healthcare|health|infra|infrastructure|constructions|builders|developers|associates|consultancy|consulting|services|software|institute|university|college|foundation|trust|authority|department|ministry|bank|exports|traders|agro|foods|motors|electricals|engineering|projects|realty|estates|networks|digital|ventures|capital|holdings|international|global|centre|center|hub|studio|co\\.";
export const COMPANY_RE = new RegExp(`\\b(?:${COMPANY_WORDS})\\b`, "i");

export const ADDRESS_RE = /\b(?:road|rd\.?|street|st\.?|floor|plot|sector|nagar|colony|hyderabad|telangana|india|pin|pincode|opp\.?|near|block|hills|phase|lane|avenue|building|tower|kukatpally|madhapur|gachibowli|secunderabad|banjara|jubilee|ameerpet|uppal)\b|\b\d{6}\b/i;
export const TITLES = /^(?:mr|mrs|ms|miss|dr|prof|shri|smt|sri|er|ca|adv)\.?\s+/i;
export const PHONE_LABEL = /^\s*(?:tel|ph|phone|mob|mobile|cell|m|t|p|c|w|whatsapp|fax|f|o|direct|landline)\b[\s.:\-/|]*/i;
const GENERIC_MAIL_DOMAINS = new Set(["gmail","yahoo","outlook","hotmail","rediffmail","icloud","proton","protonmail","live","msn","ymail"]);

export function emptyCard() {
  return { name: "", role: "", company: "", phone: "", phone2: "", email: "", website: "", rawText: "", warnings: [] };
}

function clean(s) {
  return String(s || "").replace(/\s+/g, " ").replace(/^[ \t|•·:;,\-–—]+|[ \t|•·:;,\-–—]+$/g, "");
}

/** Return [E.164 or "", isMobile]. Handles +91, 0-prefix, 91-prefix, spaces/dashes. */
export function normalizePhone(raw, defaultRegion = "IN") {
  if (!raw) return ["", false];
  const s = String(raw).trim();
  const digits = s.replace(/\D/g, "");
  if (!digits) return ["", false];
  let cand = "";
  if (s.startsWith("00")) cand = "+" + digits.replace(/^0+/, "");
  else if (s.startsWith("+")) cand = "+" + digits;
  else if (digits.length === 12 && digits.startsWith("91")) cand = "+" + digits;
  else if (digits.length === 11 && digits.startsWith("0")) cand = "+91" + digits.slice(1);
  else if (digits.length === 13 && digits.startsWith("091")) cand = "+91" + digits.slice(3);
  else cand = defaultRegion === "IN" ? "+91" + digits : "+" + digits;

  if (cand.startsWith("+91")) {
    const nat = cand.slice(3);
    if (nat.length !== 10) return ["", false];
    if (!/^[2-9]/.test(nat)) return ["", false];
    return [cand, /^[6-9]/.test(nat)];
  }
  const rest = cand.slice(1);
  if (rest.length >= 8 && rest.length <= 15) return [cand, true];
  return ["", false];
}

export function formatPhoneDisplay(e164) {
  if (!e164) return "";
  if (e164.startsWith("+91") && e164.length === 13) {
    const n = e164.slice(3);
    if (/^[6-9]/.test(n)) return `+91 ${n.slice(0, 5)} ${n.slice(5)}`;
    const std2 = n.slice(0, 2);
    if (["11", "22", "33", "40", "44", "20", "79", "80", "12", "14", "33"].includes(std2)) {
      return `+91 ${n.slice(0, 2)} ${n.slice(2, 6)} ${n.slice(6)}`;
    }
    return `+91 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
  }
  return e164;
}

export function whatsappDigits(e164) {
  return String(e164 || "").replace(/\D/g, "");
}

function findPhones(lines) {
  const found = [];
  const used = new Set();
  const seen = new Set();
  const phoneChunk = /(?:\+|00)?\d[\d\s\-().]{6,}\d/g;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (EMAIL_RE.test(line) && !/\d{8,}/.test(line.replace(EMAIL_RE, "").replace(/\D/g, ""))) {
      EMAIL_RE.lastIndex = 0;
      continue;
    }
    EMAIL_RE.lastIndex = 0;
    let text = line.replace(EMAIL_RE, " ");
    text = text.replace(PHONE_LABEL, "");
    const chunks = text.match(phoneChunk) || [];
    for (const chunk of chunks) {
      if (chunk.replace(/\D/g, "").length < 8) continue;
      let [e164, mob] = normalizePhone(chunk);
      if (!e164 && chunk.trim().includes(" ")) {
        for (const part of chunk.split(/\s{2,}|[/;,]/)) {
          const [e, mb] = normalizePhone(part);
          if (e && !seen.has(e)) { seen.add(e); found.push([e, mb]); used.add(i); }
        }
        continue;
      }
      if (e164 && !seen.has(e164)) { seen.add(e164); found.push([e164, mob]); used.add(i); }
    }
  }
  return [found, used];
}

function looksLikePerson(t) {
  const s = t.trim().replace(TITLES, "");
  if (/[\d@/\\:]/.test(s)) return false;
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length < 1 || words.length > 4) return false;
  if (ROLE_RE.test(s) || COMPANY_RE.test(s)) return false;
  if (!words.every((w) => /^[A-Za-z][A-Za-z.'\-]*$/.test(w))) return false;
  if (words.length === 1 && words[0].length < 3) return false;
  return words.every((w) => w[0] === w[0].toUpperCase() && /[A-Z]/.test(w[0]));
}

export function parseCard(lines) {
  const cleaned = [];
  for (const item of lines) {
    const text = typeof item === "string" ? item : item.text;
    const height = typeof item === "string" ? 0 : (item.height || 0);
    const t = clean(text);
    if (t) cleaned.push({ text: t, height });
  }
  const texts = cleaned.map((c) => c.text);
  const heights = cleaned.map((c) => c.height);
  const card = emptyCard();
  card.rawText = texts.join("\n");
  const joined = texts.join("\n");
  const consumed = new Set();

  const em = joined.match(EMAIL_RE);
  if (em) card.email = em[0].replace(/\s/g, "").toLowerCase().replace(/\.+$/, "");
  texts.forEach((t, i) => {
    if (EMAIL_RE.test(t)) {
      EMAIL_RE.lastIndex = 0;
      let rest = clean(t.replace(EMAIL_RE, "").replace(PHONE_LABEL, ""));
      rest = rest.replace(/^(?:e-?mail|email|mail|e)\b[\s.:\-]*/i, "").trim();
      if (rest.length < 4) consumed.add(i);
    }
    EMAIL_RE.lastIndex = 0;
  });

  const [phones, pused] = findPhones(texts);
  const mobiles = phones.filter((p) => p[1]).map((p) => p[0]);
  const others = phones.filter((p) => !p[1]).map((p) => p[0]);
  const ordered = mobiles.concat(others);
  if (ordered.length) {
    card.phone = ordered[0];
    card.phone2 = ordered.slice(1).join(", ");
    if (!mobiles.length) card.warnings.push("Only landline-type number found – WhatsApp may not work.");
  }
  for (const i of pused) {
    let residue = texts[i].replace(PHONE_LABEL, "").replace(/(?:\+|00)?\d[\d\s\-().]{6,}\d/g, " ");
    residue = residue.replace(/\b(?:tel|ph|phone|mob|mobile|cell|fax|m|t|p|o|w|whatsapp|direct)\b[\s.:\-/|,]*/gi, " ");
    if (clean(residue).length < 4) consumed.add(i);
  }

  const emailStripped = joined.replace(EMAIL_RE, " ");
  const wm = emailStripped.match(WEB_RE);
  if (wm && !wm[0].includes("@")) card.website = wm[0].replace(/[.,;]+$/, "");
  texts.forEach((t, i) => {
    if (card.website && t.replace(EMAIL_RE, " ").toLowerCase().includes(card.website.toLowerCase())) {
      let rest = clean(t.replace(new RegExp(card.website.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), ""));
      rest = rest.replace(/^(?:web|website|url|w)\b[\s.:\-]*/i, "").trim();
      if (rest.length < 4) consumed.add(i);
    }
    EMAIL_RE.lastIndex = 0;
  });

  let remaining = texts.map((t, i) => [i, t, heights[i]]).filter((row) => !consumed.has(row[0]));

  let roleIdx = null;
  for (const [i, t] of remaining) {
    if (ROLE_RE.test(t) && !COMPANY_RE.test(t) && t.length < 70 && !ADDRESS_RE.test(t)) {
      roleIdx = i; card.role = t; break;
    }
  }
  if (roleIdx == null) {
    for (const [i, t] of remaining) {
      if (ROLE_RE.test(t) && t.length < 60 && !ADDRESS_RE.test(t) && !/\b(?:pvt|ltd|limited|llp)\b/i.test(t)) {
        roleIdx = i; card.role = t; break;
      }
    }
  }
  remaining = remaining.filter((row) => row[0] !== roleIdx);

  let compIdx = null;
  for (const [i, t] of remaining) {
    if (COMPANY_RE.test(t) && !ADDRESS_RE.test(t) && t.length < 70 && !looksLikePerson(t)) {
      compIdx = i; card.company = t; break;
    }
  }
  if (compIdx == null) {
    for (const [i, t] of remaining) {
      if (COMPANY_RE.test(t) && t.length < 70 && !looksLikePerson(t)) {
        compIdx = i; card.company = t; break;
      }
    }
  }
  remaining = remaining.filter((row) => row[0] !== compIdx);

  const cands = remaining.filter(([, t]) => looksLikePerson(t) && !ADDRESS_RE.test(t));
  if (cands.length) {
    const maxH = Math.max(...cands.map((c) => c[2]));
    const top = cands.filter((c) => c[2] >= maxH * 0.9);
    let [i, t, h] = top[0];
    card.name = t;
    const drop = new Set([i]);
    if (t.replace(TITLES, "").split(/\s+/).filter(Boolean).length === 1) {
      for (const [j, t2, h2] of cands) {
        if (Math.abs(j - i) === 1 && t2.split(/\s+/).length === 1 && Math.abs(h2 - h) <= 0.25 * Math.max(h, 1)) {
          card.name = j > i ? `${t} ${t2}` : `${t2} ${t}`;
          drop.add(j);
          break;
        }
      }
    }
    remaining = remaining.filter((row) => !drop.has(row[0]));
  }
  if (!card.name && card.email) {
    const local = card.email.split("@")[0];
    const parts = local.replace(/\d+/g, "").split(/[._\-]+/).filter((p) => p.length > 1);
    const host0 = card.email.split("@")[1].split(".")[0];
    if (parts.length >= 1 && parts.length <= 3 && !["info", "contact", "sales"].includes(host0)) {
      card.name = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
      card.warnings.push("Name guessed from email – please check.");
    }
  }
  if (!card.company) {
    let dom = "";
    if (card.email) {
      const d = card.email.split("@")[1].split(".")[0];
      if (!GENERIC_MAIL_DOMAINS.has(d.toLowerCase())) dom = d;
    }
    if (!dom && card.website) {
      dom = card.website.replace(/^(?:https?:\/\/)?(?:www\.)?/i, "").split(".")[0];
    }
    if (dom) {
      card.company = dom.charAt(0).toUpperCase() + dom.slice(1);
      card.warnings.push("Company guessed from email/website – please check.");
    }
  }
  if (!card.name) card.warnings.push("Could not find the name – please type it.");
  return card;
}
