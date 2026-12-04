(function (root) {
  "use strict";
  const copy = value => JSON.parse(JSON.stringify(value));
  const canonical = value => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
  const equal = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
  function clean(payload) {
    const { weekFrom, weekTo, ...plan } = payload.storage.wochenplan_plan_v10;
    if (plan.schedule) plan.schedule = Object.fromEntries(Object.entries(plan.schedule)
      .filter(([, day]) => !day || typeof day !== "object" || Array.isArray(day) || Object.keys(day).length));
    return { storage: { wochenplan_master_v10: payload.storage.wochenplan_master_v10, wochenplan_plan_v10: plan } };
  }
  function diff(before, after, path = []) {
    if (equal(before, after)) return [];
    const object = v => v && typeof v === "object" && !Array.isArray(v);
    if (object(before) && object(after) && !(path.length === 5 && path[2] === "schedule")) {
      return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
        .flatMap(k => diff(before[k], after[k], [...path, k]));
    }
    return [{ path, before: before ?? null, after: after ?? null, before_exists: before !== undefined, after_exists: after !== undefined }];
  }
  const at = (payload, path) => path.reduce((v, k) => v != null && Object.prototype.hasOwnProperty.call(v, k) ? v[k] : undefined, payload);
  function conflicts(payload, changes) {
    return (changes || []).filter(c => {
      let value = at(payload, c.path);
      // A new shift can replace an empty server day left by a prior deletion.
      if (!c.before_exists && c.path.length === 4 && c.path[2] === "schedule" &&
          value && typeof value === "object" && !Array.isArray(value) && !Object.keys(value).length) value = undefined;
      return (value !== undefined) !== c.before_exists || (c.before_exists && !equal(value, c.before));
    });
  }
  function apply(payload, changes) {
    const result = copy(payload);
    if (conflicts(result, changes).length) throw new Error("Der Plan wurde an einer vorgeschlagenen Stelle geändert. Bitte zuerst vergleichen.");
    for (const c of changes) {
      let parent = result;
      for (const k of c.path.slice(0, -1)) {
        if (!parent[k] || typeof parent[k] !== "object") throw new Error("Der Plan wurde inzwischen geändert. Bitte zuerst vergleichen.");
        parent = parent[k];
      }
      if (c.after_exists) parent[c.path.at(-1)] = copy(c.after); else delete parent[c.path.at(-1)];
    }
    return result;
  }
  // Führt die eigenen, noch nicht gesicherten Änderungen eines Geräts mit einem neueren
  // Filialstand zusammen. base = letzter gemeinsam bekannter Stand, local = Gerät,
  // remote = Filialplan. Änderungen, die der Filialplan schon enthält (z. B. weil die
  // Antwort auf das eigene Speichern verloren ging), gelten als erledigt. Berührt beides
  // dieselbe Stelle unterschiedlich, wird nichts zusammengeführt.
  function rebase(base, local, remote) {
    const changes = diff(clean(base), clean(local));
    const cleanRemote = clean(remote);
    const contained = c => { const value = at(cleanRemote, c.path); return c.after_exists ? equal(value, c.after) : value === undefined; };
    const open = changes.filter(c => !contained(c));
    if (conflicts(cleanRemote, open).length) return { status: "conflict", changes: open };
    let merged;
    try { merged = apply(remote, open); } catch (_) { return { status: "conflict", changes: open }; }
    // Sicherung: Jede eigene Änderung muss im Ergebnis stehen, sonst lieber nachfragen.
    const result = clean(merged);
    const kept = changes.every(c => { const value = at(result, c.path); return c.after_exists ? equal(value, c.after) : value === undefined; });
    if (!kept) return { status: "conflict", changes: open };
    return { status: open.length ? "merged" : "contained", payload: merged, changes: open, matchesLocal: equal(result, clean(local)) };
  }
  // --- Lesbare Beschreibung einer Änderung für Verlauf und Vergleich --------------------
  const WEEKDAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  function dayText(iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!match) return String(iso || "");
    return `${WEEKDAYS[new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])).getUTCDay()]} ${match[3]}.${match[2]}.`;
  }
  function entryText(value) {
    if (!value || typeof value !== "object") return "frei";
    const labels = { off: "frei", vacation: "Urlaub", sick: "Krank", holiday: "Feiertag" };
    if (Object.prototype.hasOwnProperty.call(labels, value.type)) return labels[value.type];
    const times = value.start && value.end ? `${value.start}–${value.end}` : (value.code || value.label || "Eintrag");
    const special = value.specialWork?.start && value.specialWork?.end ? ` + Sonderzeit ${value.specialWork.start}–${value.specialWork.end}` : "";
    return (value.type === "external-help" ? "Aushilfe " : "") + times + special;
  }
  // Rückgabe: Liste lesbarer Zeilen; [] = rein technische Angabe ohne sichtbare Wirkung;
  // null = unbekannte Stelle, die der Aufrufer wie bisher ausführlich zeigt.
  function describe(change, employees = []) {
    const path = change?.path || [];
    if (path[0] !== "storage") return null;
    const name = id => (employees || []).find(person => String(person.id) === String(id))?.name || String(id);
    if (path[1] === "wochenplan_plan_v10") {
      if (path[2] === "monthlyPlanBaselines") {
        // Zeitstempel und Vergleichsstände begleiten eine Planänderung, sind aber selbst keine.
        if (path.length === 4 && !change.before_exists) return [`Monatsplan ${path[3]} festgeschrieben`];
        if (path.length === 4 && !change.after_exists) return [`Festschreibung ${path[3]} aufgehoben`];
        return [];
      }
      if (path[2] === "dayClosings") {
        const closing = (value, exists) => exists && value ? `${value} Uhr` : "normal";
        if (path.length === 4) return [`${dayText(path[3])} · Ladenschluss ${closing(change.before, change.before_exists)} → ${closing(change.after, change.after_exists)}`];
        const before = change.before && typeof change.before === "object" ? change.before : {};
        const after = change.after && typeof change.after === "object" ? change.after : {};
        return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort().filter(day => before[day] !== after[day])
          .map(day => `${dayText(day)} · Ladenschluss ${closing(before[day], day in before)} → ${closing(after[day], day in after)}`);
      }
      if (path[2] === "schedule" && path.length === 5) return [`${dayText(path[3])} · ${name(path[4])} · ${entryText(change.before)} → ${entryText(change.after)}`];
      if (path[2] === "schedule" && path.length === 4) {
        const before = change.before && typeof change.before === "object" ? change.before : {};
        const after = change.after && typeof change.after === "object" ? change.after : {};
        return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(id => !equal(before[id], after[id]))
          .map(id => `${dayText(path[3])} · ${name(id)} · ${entryText(before[id])} → ${entryText(after[id])}`);
      }
      if (path[2] === "absences") {
        const key = item => `${item.employeeId}|${item.type}|${item.from}|${item.to}`;
        const before = Array.isArray(change.before) ? change.before : [], after = Array.isArray(change.after) ? change.after : [];
        const had = new Set(before.map(key)), has = new Set(after.map(key));
        const line = (item, verb) => `${item.type === "sick" ? "Krank" : "Urlaub"} · ${name(item.employeeId)} · ${dayText(item.from)}${item.to !== item.from ? " bis " + dayText(item.to) : ""} ${verb}`;
        return [...after.filter(item => !had.has(key(item))).map(item => line(item, "eingetragen")),
          ...before.filter(item => !has.has(key(item))).map(item => line(item, "entfernt"))];
      }
      if (path[2] === "salesByDate") return [path[3] ? `Umsatz ${dayText(path[3])} geändert` : "Umsätze geändert"];
      if (path[2] === "vacationCalendar") return ["Urlaubswünsche geändert"];
      return null;
    }
    if (path[1] === "wochenplan_master_v10") {
      if (path[2] !== "employees") return ["Teamdaten geändert"];
      const before = Array.isArray(change.before) ? change.before : [], after = Array.isArray(change.after) ? change.after : [];
      const lines = [];
      for (const person of after) {
        const old = before.find(item => item.id === person.id);
        if (!old) lines.push(`Team · ${person.name || person.id} hinzugefügt`);
        else if (!equal(old, person)) lines.push(`Team · ${person.name || person.id} geändert`);
      }
      for (const person of before) if (!after.some(item => item.id === person.id)) lines.push(`Team · ${person.name || person.id} entfernt`);
      return lines.length ? lines : ["Teamdaten geändert"];
    }
    return null;
  }
  function affectsCell(change, day, employee) {
    const p = change.path || [];
    if (p[1] !== "wochenplan_plan_v10") return false;
    if (p[2] === "schedule") {
      if (p[3] !== day) return false;
      return p.length >= 5 ? p[4] === employee : Boolean(change.before?.[employee] || change.after?.[employee]);
    }
    if (p[2] === "absences") {
      return [...(Array.isArray(change.before) ? change.before : []), ...(Array.isArray(change.after) ? change.after : [])]
        .some(a => a.employeeId === employee && a.from <= day && a.to >= day);
    }
    return false;
  }
  function items(proposal) {
    return (proposal.changes || []).map((change, index) => ({ change, index,
      status: change.decision || (proposal.status === "pending" ? "pending" : proposal.status) }));
  }
  function reviewItems(proposal) {
    const all = items(proposal);
    const visible = [], timestamps = [];
    for (const item of all) {
      const path = item.change.path;
      const isTimestamp = path?.[0] === "storage" && path[1] === "wochenplan_plan_v10" &&
        path[2] === "monthlyPlanBaselines" && path[4] === "changeTimestamps" &&
        (path.length === 5 || path.length === 6);
      if (isTimestamp) timestamps.push(item);
      else visible.push({ ...item, indices: [item.index] });
    }
    const leftoverIndices = [];
    for (const item of timestamps) {
      if (item.status !== "pending") continue;
      const { path, before, after } = item.change;
      const keys = path.length === 6 ? [path[5]] :
        [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])]
          .filter(key => !equal(before?.[key], after?.[key]));
      const shift = keys.length && visible.find(entry => {
        const [storage, plan, section, day, employee] = entry.change.path || [];
        return entry.status === "pending" && storage === "storage" &&
          plan === path[1] && section === "schedule" && day?.slice(0, 7) === path[3] &&
          keys.every(key => {
            const prefix = day + "::";
            if (!key.startsWith(prefix)) return false;
            const id = key.slice(prefix.length);
            return employee ? employee === id : affectsCell(entry.change, day, id);
          });
      });
      if (shift) shift.indices.push(item.index);
      else leftoverIndices.push(item.index);
    }
    return { visible, leftoverIndices };
  }
  const pending = proposal => items(proposal).filter(item => item.status === "pending").map(item => item.change);
  root.WochenplanProposals = Object.freeze({ equal, clean, diff: (a, b) => diff(clean(a), clean(b)), conflicts, apply, rebase, describe, affectsCell, items, pending, reviewItems });
})(typeof window === "undefined" ? globalThis : window);
