// Woche kopieren: überträgt die Arbeitsschichten einer Woche (Mo–Sa) in eine andere Woche.
// Kopiert werden nur Arbeitsschichten. Krank, Urlaub und Feiertage der Quellwoche
// bleiben außen vor, und in der Zielwoche wird nichts überschrieben: Belegte Tage,
// Abwesenheiten und Feiertage dort bleiben, wie sie sind.
// Die Regeln der App werden hereingereicht, damit diese Datei ohne DOM testbar ist.
(function (root) {
  function copyPlanning2WeekShifts(options) {
    const { plan, employees, sourceMondayIso, targetMondayIso, shiftDay, resolve, isWorkShift, applyShift, isActiveOn } = options;
    const result = { copied: 0, skippedOccupied: 0, skippedInactive: 0, sourceShifts: 0, cells: [] };
    if (!plan || !sourceMondayIso || !targetMondayIso || sourceMondayIso === targetMondayIso) return result;
    for (let offset = 0; offset < 6; offset += 1) {
      const sourceIso = shiftDay(sourceMondayIso, offset);
      const targetIso = shiftDay(targetMondayIso, offset);
      (employees || []).forEach((employee) => {
        const entry = plan.schedule?.[sourceIso]?.[employee.id];
        const resolved = resolve(plan, employee, sourceIso);
        if (!entry || resolved?.type !== 'shift' || resolved?.isHoliday === true || !isWorkShift(entry)) return;
        result.sourceShifts += 1;
        if (typeof isActiveOn === 'function' && !isActiveOn(employee, targetIso)) {
          result.skippedInactive += 1;
          return;
        }
        const applied = applyShift(plan, employee, targetIso, entry);
        if (applied?.ok) {
          result.copied += 1;
          result.cells.push({ dayIso: targetIso, employeeId: employee.id });
        } else {
          result.skippedOccupied += 1;
        }
      });
    }
    return result;
  }

  root.Planning2WeekCopy = { copyPlanning2WeekShifts };
})(typeof window !== 'undefined' ? window : globalThis);
