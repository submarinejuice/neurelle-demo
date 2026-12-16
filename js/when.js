// "design review next Friday at 2pm" -> { title, date }. Local time throughout.
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export function parseWhen(text, now = new Date()) {
  let s = " " + text.trim() + " ", d = new Date(now.getFullYear(), now.getMonth(), now.getDate()), found = false, m;
  const take = re => { m = s.match(re); if (m) s = s.replace(m[0], " "); return m; };
  let h = null, min = 0;
  if (take(/\s(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i)) { if (+m[1] >= 1 && +m[1] <= 12 && +(m[2] || 0) < 60) { h = (+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0); min = +(m[2] || 0); } }
  else if (take(/\sat\s+(\d{1,2}):(\d{2})\b/i)) { if (+m[1] < 24 && +m[2] < 60) { h = +m[1]; min = +m[2]; } }
  if (take(/\s(?:on\s+)?(\d{4})-(\d{2})-(\d{2})\b/)) { d = new Date(+m[1], +m[2] - 1, +m[3]); found = d.getMonth() === +m[2] - 1 && d.getDate() === +m[3]; if (!found) return null; }
  else if (take(/\sin\s+(\d{1,3})\s+(day|week)s?\b/i)) { d.setDate(d.getDate() + m[1] * (/week/i.test(m[2]) ? 7 : 1)); found = true; }
  else if (take(/\stomorrow\b/i)) { d.setDate(d.getDate() + 1); found = true; }
  else if (take(/\stoday\b/i)) found = true;
  else if (take(new RegExp(`\\s(?:on\\s+)?(${MONTHS.join("|")})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, "i"))) {
    const mo = MONTHS.indexOf(m[1].toLowerCase()), day = +m[2], today = d; d = new Date(today.getFullYear(), mo, day);
    if (d.getMonth() !== mo) return null; if (d < today) d = new Date(today.getFullYear() + 1, mo, day); found = true;
  } else if (take(new RegExp(`\\s(?:on\\s+)?(next\\s+)?(${DAYS.join("|")})\\b`, "i"))) {      // "next Friday": the one in the following week
    const gap = (DAYS.indexOf(m[2].toLowerCase()) - d.getDay() + 7) % 7 || 7;
    const sameWeek = (d.getDay() + 6) % 7 + gap < 7; d.setDate(d.getDate() + gap + (m[1] && sameWeek ? 7 : 0)); found = true;
  }
  if (!found) return null;
  if (h != null) d.setHours(h, min);
  return { title: s.replace(/\s+/g, " ").trim().replace(/^(add|schedule)\s+(an?\s+)?/i, "") || "Untitled", date: d, timed: h != null };
}
