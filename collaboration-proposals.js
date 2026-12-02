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
  root.WochenplanProposals = Object.freeze({ equal, clean, diff: (a, b) => diff(clean(a), clean(b)), conflicts, apply, rebase, affectsCell, items, pending, reviewItems });
})(typeof window === "undefined" ? globalThis : window);
