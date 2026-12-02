// Ersatz bei Ausfall: ordnet die Personen, die an einem Tag frei sind, danach,
// wie gut sie eine ausgefallene Schicht übernehmen können.
// Reine Aufbereitung ohne DOM- und Speicherzugriff.
(function (root) {
  function clock(minutes) {
    const absolute = Math.abs(Math.round(minutes));
    return Math.floor(absolute / 60) + ':' + String(absolute % 60).padStart(2, '0');
  }

  function describe(person, shiftMinutes) {
    const remaining = Number(person.remainingMinutes) || 0;
    const after = remaining - shiftMinutes;
    if (person.isGfb) {
      return after >= 0
        ? 'Noch ' + clock(remaining) + ' h im Monat frei'
        : 'Monatsgrenze würde um ' + clock(after) + ' h überschritten';
    }
    if (after >= 0) return 'Noch ' + clock(remaining) + ' h offen diese Woche';
    if (remaining > 0) return 'Noch ' + clock(remaining) + ' h offen, danach ' + clock(after) + ' h über Soll';
    return 'Soll schon erreicht, danach ' + clock(after) + ' h über Soll';
  }

  function buildPlanning2CoverCandidates(input) {
    const shiftMinutes = Math.max(0, Number(input?.shiftMinutes) || 0);
    const list = (Array.isArray(input?.people) ? input.people : []).map((person) => {
      const remaining = Number(person.remainingMinutes) || 0;
      const blocked = Boolean(person.availabilityNote);
      const fits = remaining - shiftMinutes >= 0;
      const notes = [];
      if (!blocked && person.freeDaysLeft === 1 && !person.isGfb) notes.push('Einziger freier Tag der Woche');
      return {
        id: person.id,
        name: String(person.name || '—'),
        role: String(person.role || ''),
        remainingMinutes: remaining,
        isGfb: Boolean(person.isGfb),
        status: blocked ? 'blocked' : fits ? 'fits' : 'over',
        text: blocked ? String(person.availabilityNote) : describe(person, shiftMinutes),
        notes
      };
    });
    const order = { fits: 0, over: 1, blocked: 2 };
    // Wochenstunden (Teilzeit) und Monatsstunden (GFB) sind nicht vergleichbar. Wer noch
    // offene Wochenstunden hat, steht deshalb vor den GFB-Kräften.
    return list.sort((a, b) => order[a.status] - order[b.status]
      || Number(a.isGfb) - Number(b.isGfb)
      || a.notes.length - b.notes.length
      || b.remainingMinutes - a.remainingMinutes
      || a.name.localeCompare(b.name, 'de'));
  }

  root.Planning2AbsenceCover = { buildPlanning2CoverCandidates };
})(typeof window !== 'undefined' ? window : globalThis);
