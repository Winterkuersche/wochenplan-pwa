// Tagesbild: zeigt einen Tag als Zeitleiste mit einem Balken pro Person.
// Reine Aufbereitung ohne Zugriff auf Speicher oder DOM, damit sie testbar bleibt.
(function (root) {
  const DAY_START = 535; // 08:55, erster Öffner
  const DAY_END = 1150; // 19:10, Abschluss nach Ladenschluss
  const ABSENCE_LABELS = { vacation: 'Urlaub', sick: 'Krank', holiday: 'Feiertag' };

  function toMinutes(value) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''));
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  }

  function toClock(minutes) {
    const safe = Math.max(0, Math.round(minutes));
    return Math.floor(safe / 60) + ':' + String(safe % 60).padStart(2, '0');
  }

  function barKind(start, end) {
    if (start <= 540 && end >= 1140) return 'full';
    return start < 660 ? 'early' : 'late';
  }

  function buildPlanning2DayTimelineModel(input) {
    const people = Array.isArray(input?.people) ? input.people : [];
    const rows = [];
    const absent = { vacation: [], sick: [], holiday: [], off: [] };

    people.forEach((person) => {
      const name = String(person?.name || '—');
      const start = toMinutes(person?.start);
      const end = toMinutes(person?.end);
      const hasShift = person?.type === 'shift' && start !== null && end !== null && end > start;
      const specialStart = toMinutes(person?.special?.start);
      const specialEnd = toMinutes(person?.special?.end);
      const hasSpecial = specialStart !== null && specialEnd !== null && specialEnd > specialStart;
      if (!hasShift && !hasSpecial) {
        const group = Object.prototype.hasOwnProperty.call(absent, person?.type) ? person.type : 'off';
        absent[group].push(name);
        return;
      }
      const bars = [];
      if (hasShift) bars.push({ start, end, kind: barKind(start, end), label: toClock(start) + '–' + toClock(end) });
      if (hasSpecial) bars.push({ start: specialStart, end: specialEnd, kind: 'special', label: 'Sonderzeit ' + toClock(specialStart) + '–' + toClock(specialEnd) });
      rows.push({ name, role: String(person?.role || ''), bars, counts: hasShift ? { start, end } : null });
    });

    rows.sort((a, b) => a.bars[0].start - b.bars[0].start || a.bars[0].end - b.bars[0].end || a.name.localeCompare(b.name, 'de'));

    // Früherer Ladenschluss (z. B. Heiligabend): Der Tag endet dann zur Schließzeit statt um 19:10.
    const close = Number.isFinite(input?.closeMinutes) && input.closeMinutes > 540 && input.closeMinutes < 1140 ? input.closeMinutes : null;
    const dayEnd = close ?? DAY_END;
    let axisStart = DAY_START;
    let axisEnd = dayEnd;
    rows.forEach((row) => row.bars.forEach((bar) => {
      if (bar.start < axisStart) axisStart = Math.floor(bar.start / 60) * 60;
      if (bar.end > axisEnd) axisEnd = Math.ceil(bar.end / 60) * 60;
    }));
    const span = axisEnd - axisStart;
    const left = (minute) => Math.round(((minute - axisStart) / span) * 10000) / 100;
    const width = (start, end) => Math.round(((end - start) / span) * 10000) / 100;

    rows.forEach((row) => row.bars.forEach((bar) => {
      bar.left = left(bar.start);
      bar.width = width(bar.start, bar.end);
    }));

    const ticks = [];
    for (let minute = Math.ceil(axisStart / 60) * 60; minute <= axisEnd; minute += 60) {
      ticks.push({ minute, label: String(minute / 60), left: left(minute) });
    }

    // Besetzungsstreifen: wie viele Personen mit regulärer Schicht sind gleichzeitig da?
    const boundaries = new Set([DAY_START, 540, dayEnd]);
    rows.forEach((row) => {
      if (!row.counts) return;
      [row.counts.start, row.counts.end].forEach((minute) => {
        if (minute > DAY_START && minute < dayEnd) boundaries.add(minute);
      });
    });
    const sorted = [...boundaries].sort((a, b) => a - b);
    const staffing = [];
    for (let index = 0; index < sorted.length - 1; index += 1) {
      const start = sorted[index];
      const end = sorted[index + 1];
      const count = rows.filter((row) => row.counts && row.counts.start <= start && row.counts.end > start).length;
      // Vor 9:00 genügt der Öffner allein, danach sollen zwei Personen da sein.
      const required = start < 540 ? 1 : 2;
      const level = count === 0 ? 'none' : count < required ? 'single' : 'ok';
      const previous = staffing[staffing.length - 1];
      if (previous && previous.count === count && previous.level === level) {
        previous.end = end;
        previous.width = width(previous.start, end);
      } else {
        staffing.push({ start, end, count, level, left: left(start), width: width(start, end) });
      }
    }

    const gaps = (Array.isArray(input?.gaps) ? input.gaps : [])
      .filter((gap) => Number.isFinite(gap?.start) && Number.isFinite(gap?.end) && gap.end > gap.start)
      .map((gap) => {
        const start = Math.max(axisStart, gap.start);
        const end = Math.min(axisEnd, gap.end);
        return { start, end, label: toClock(gap.start) + '–' + toClock(gap.end), left: left(start), width: Math.max(width(start, end), 0.8) };
      });

    const absentGroups = [
      { label: ABSENCE_LABELS.vacation, names: absent.vacation },
      { label: ABSENCE_LABELS.sick, names: absent.sick },
      { label: ABSENCE_LABELS.holiday, names: absent.holiday },
      { label: 'Frei', names: absent.off }
    ].filter((group) => group.names.length);

    return { axisStart, axisEnd, ticks, rows, staffing, gaps, absentGroups, closeMinutes: close };
  }

  function renderPlanning2DayTimelineHtml(model, escapeHtml) {
    const esc = typeof escapeHtml === 'function' ? escapeHtml : (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
    const position = (item) => 'left:' + item.left + '%;width:' + item.width + '%';
    const gapBands = model.gaps.map((gap) => '<span class="dayTimelineGap" style="' + position(gap) + '"></span>').join('');
    const gridLines = model.ticks.map((tick) => '<span class="dayTimelineLine" style="left:' + tick.left + '%"></span>').join('');
    const track = (inner) => '<div class="dayTimelineTrack">' + gridLines + gapBands + inner + '</div>';

    let html = '';
    if (model.gaps.length) {
      html += '<p class="dayTimelineAlert">Zu wenig besetzt: ' + model.gaps.map((gap) => esc(gap.label)).join(', ') + '</p>';
    }
    html += '<div class="dayTimelineAxis" aria-hidden="true"><div class="dayTimelineTrack dayTimelineTicks">'
      + model.ticks.map((tick) => '<span class="dayTimelineTick" style="left:' + tick.left + '%">' + esc(tick.label) + '</span>').join('')
      + '</div></div>';
    html += '<div class="dayTimelineRow dayTimelineStaffing"><div class="dayTimelineName">Besetzung</div>'
      + track(model.staffing.map((segment) => '<span class="dayTimelineCount dayTimelineCount--' + segment.level + '" style="' + position(segment) + '" title="'
        + esc(toClock(segment.start) + '–' + toClock(segment.end) + ': ' + segment.count + (segment.count === 1 ? ' Person' : ' Personen')) + '">' + (segment.width >= 6 ? segment.count : '') + '</span>').join(''))
      + '</div>';
    if (!model.rows.length) {
      html += '<p class="dayTimelineEmpty">Für diesen Tag ist noch niemand eingeplant.</p>';
    }
    model.rows.forEach((row) => {
      const times = row.bars.map((bar) => bar.label).join(' · ');
      html += '<div class="dayTimelineRow"><div class="dayTimelineName"><b>' + esc(row.name) + '</b><span>' + esc(times) + '</span></div>'
        + track(row.bars.map((bar) => '<span class="dayTimelineBar dayTimelineBar--' + bar.kind + '" style="' + position(bar) + '"></span>').join(''))
        + '</div>';
    });
    if (model.absentGroups.length) {
      html += '<dl class="dayTimelineAbsent">' + model.absentGroups.map((group) => '<div><dt>' + esc(group.label) + '</dt><dd>' + group.names.map(esc).join(', ') + '</dd></div>').join('') + '</dl>';
    }
    return html;
  }

  root.Planning2DayTimeline = { buildPlanning2DayTimelineModel, renderPlanning2DayTimelineHtml };
})(typeof window !== 'undefined' ? window : globalThis);
