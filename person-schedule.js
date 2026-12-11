// Schichtplan einer einzelnen Person für eine Woche oder einen Monat.
// Reine Aufbereitung ohne Zugriff auf Seite oder Speicher, damit sie sich einfach testen lässt.
(function initPersonSchedule(root) {
  const WEEKDAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  const pad = (value) => String(value).padStart(2, "0");
  const toIso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const parseIso = (isoDate) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ""));
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return toIso(date) === isoDate ? date : null;
  };
  const hours = (minutes) => `${Math.floor(minutes / 60)}:${pad(minutes % 60)} h`;
  const validTime = (value) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""));

  // Geplant wird Montag bis Samstag; Sonntage erscheinen nicht.
  function buildPersonScheduleDays({ mode, weekStartIso, yearMonth }) {
    const days = [];
    if (mode === "week") {
      const start = parseIso(weekStartIso);
      if (!start) return days;
      for (let offset = 0; offset < 6; offset += 1) {
        const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
        if (day.getDay() !== 0) days.push(toIso(day));
      }
      return days;
    }
    const match = /^(\d{4})-(\d{2})$/.exec(String(yearMonth || ""));
    if (!match) return days;
    const year = Number(match[1]), month = Number(match[2]) - 1;
    for (let day = new Date(year, month, 1); day.getMonth() === month; day.setDate(day.getDate() + 1)) {
      if (day.getDay() !== 0) days.push(toIso(day));
    }
    return days;
  }

  function describePersonScheduleEntry(resolved) {
    const entry = resolved?.sourceEntry || null;
    const minutes = Math.max(0, Number(resolved?.minutesForMonth) || 0);
    const span = validTime(entry?.start) && validTime(entry?.end) ? `${entry.start}–${entry.end}` : "";
    if (resolved?.type === "shift") {
      const special = entry?.specialWork && validTime(entry.specialWork.start) && validTime(entry.specialWork.end)
        ? `${entry.specialWork.start}–${entry.specialWork.end}` : "";
      const times = [span, special].filter(Boolean).join(" und ");
      return { kind: "shift", text: times || "Schicht", detail: minutes ? hours(minutes) : "", minutes };
    }
    if (resolved?.type === "external-help") {
      const where = entry?.branch ? `Aushilfe ${entry.branch}` : "Aushilfe";
      return { kind: "shift", text: span ? `${span} · ${where}` : where, detail: minutes ? hours(minutes) : "", minutes };
    }
    if (resolved?.type === "vacation") return { kind: "absence", text: "Urlaub", detail: "", minutes: 0 };
    if (resolved?.type === "sick") return { kind: "absence", text: "Krank", detail: "", minutes: 0 };
    if (resolved?.type === "holiday") return { kind: "absence", text: resolved.holidayName || "Feiertag", detail: "", minutes: 0 };
    if (resolved?.type === "off" && entry) return { kind: "off", text: "Frei", detail: "", minutes: 0 };
    return { kind: "empty", text: "–", detail: "", minutes: 0 };
  }

  function buildPersonScheduleRows(days, resolve) {
    return (days || []).map((isoDate) => {
      const date = parseIso(isoDate);
      const described = describePersonScheduleEntry(typeof resolve === "function" ? resolve(isoDate) : null);
      return {
        isoDate,
        label: date ? `${WEEKDAYS[date.getDay()]} ${pad(date.getDate())}.${pad(date.getMonth() + 1)}.` : isoDate,
        weekStart: Boolean(date && date.getDay() === 1),
        ...described,
      };
    });
  }

  function summarizePersonSchedule(rows) {
    const shifts = (rows || []).filter((row) => row.kind === "shift");
    const minutes = shifts.reduce((sum, row) => sum + row.minutes, 0);
    return { shiftCount: shifts.length, minutes, text: `${shifts.length} ${shifts.length === 1 ? "Schicht" : "Schichten"} · ${hours(minutes)}` };
  }

  // Text zum Weitergeben, z. B. per Nachricht. Leere Tage bleiben im Monat weg, damit er kurz bleibt.
  function formatPersonScheduleText({ name, title, rows, skipEmpty = false }) {
    const lines = [`Schichtplan ${String(name || "").trim()}`.trim(), String(title || "").trim()].filter(Boolean);
    let firstOfBlock = true;
    for (const row of rows || []) {
      if (skipEmpty && row.kind === "empty") continue;
      if (row.weekStart && !firstOfBlock) lines.push("");
      firstOfBlock = false;
      lines.push(`${row.label} ${row.text}${row.detail ? ` (${row.detail})` : ""}`);
    }
    lines.push("", summarizePersonSchedule(rows).text);
    return lines.join("\n");
  }

  root.PersonSchedule = { buildPersonScheduleDays, describePersonScheduleEntry, buildPersonScheduleRows, summarizePersonSchedule, formatPersonScheduleText };
})(typeof window !== "undefined" ? window : globalThis);
