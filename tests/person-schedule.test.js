const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { loadScripts } = require('./test-helpers');

const { PersonSchedule } = loadScripts(['person-schedule.js']);
const shift = (start, end, minutes, extra = {}) => ({ type: 'shift', minutesForMonth: minutes, sourceEntry: { start, end, ...extra } });

test('a week lists Monday to Saturday, a month every day except Sundays', () => {
  assert.deepEqual([...PersonSchedule.buildPersonScheduleDays({ mode: 'week', weekStartIso: '2026-12-14' })],
    ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
  const month = PersonSchedule.buildPersonScheduleDays({ mode: 'month', yearMonth: '2026-12' });
  assert.equal(month[0], '2026-12-01');
  assert.equal(month.at(-1), '2026-12-31');
  assert.equal(month.length, 27, 'Dezember 2026 hat 31 Tage und 4 Sonntage');
  assert.ok(!month.includes('2026-12-06'));
  // Eine Woche über den Monatswechsel bleibt vollständig.
  assert.deepEqual([...PersonSchedule.buildPersonScheduleDays({ mode: 'week', weekStartIso: '2026-11-30' })].slice(0, 2), ['2026-11-30', '2026-12-01']);
  assert.deepEqual([...PersonSchedule.buildPersonScheduleDays({ mode: 'week', weekStartIso: 'kaputt' })], []);
  assert.deepEqual([...PersonSchedule.buildPersonScheduleDays({ mode: 'month', yearMonth: '' })], []);
});

test('each kind of day is named in plain words', () => {
  const describe = (resolved) => ({ ...PersonSchedule.describePersonScheduleEntry(resolved) });
  assert.deepEqual(describe(shift('09:00', '14:00', 300)), { kind: 'shift', text: '09:00–14:00', detail: '5:00 h', minutes: 300 });
  assert.equal(describe(shift('09:00', '13:00', 420, { specialWork: { start: '15:00', end: '18:00' } })).text, '09:00–13:00 und 15:00–18:00');
  assert.equal(describe({ type: 'external-help', minutesForMonth: 240, sourceEntry: { start: '10:00', end: '14:00', branch: 'Nord' } }).text, '10:00–14:00 · Aushilfe Nord');
  assert.equal(describe({ type: 'vacation' }).text, 'Urlaub');
  assert.equal(describe({ type: 'sick' }).text, 'Krank');
  assert.equal(describe({ type: 'holiday', holidayName: '1. Weihnachtstag' }).text, '1. Weihnachtstag');
  assert.equal(describe({ type: 'off', sourceEntry: { type: 'off' } }).text, 'Frei');
  assert.equal(describe({ type: 'off', sourceEntry: null }).kind, 'empty', 'ein nicht geplanter Tag ist kein eingetragenes Frei');
  assert.equal(describe(null).text, '–');
});

test('rows carry the weekday label and the totals count only work', () => {
  const plan = { '2026-12-14': shift('09:00', '14:00', 300), '2026-12-15': { type: 'vacation', minutesForMonth: 240 }, '2026-12-16': shift('13:00', '19:10', 360) };
  const rows = PersonSchedule.buildPersonScheduleRows(PersonSchedule.buildPersonScheduleDays({ mode: 'week', weekStartIso: '2026-12-14' }), (iso) => plan[iso]);
  assert.deepEqual(Array.from(rows, (row) => row.label), ['Mo 14.12.', 'Di 15.12.', 'Mi 16.12.', 'Do 17.12.', 'Fr 18.12.', 'Sa 19.12.']);
  assert.equal(rows[0].weekStart, true);
  assert.equal(rows[1].weekStart, false);
  assert.deepEqual({ ...PersonSchedule.summarizePersonSchedule(rows) }, { shiftCount: 2, minutes: 660, text: '2 Schichten · 11:00 h' });
  assert.equal(PersonSchedule.summarizePersonSchedule(rows.slice(0, 1)).text, '1 Schicht · 5:00 h');
});

test('the text to pass on is short and complete', () => {
  const plan = { '2026-12-14': shift('09:00', '14:00', 300), '2026-12-15': { type: 'vacation' }, '2026-12-21': shift('13:00', '19:10', 360) };
  const week = PersonSchedule.buildPersonScheduleRows(PersonSchedule.buildPersonScheduleDays({ mode: 'week', weekStartIso: '2026-12-14' }), (iso) => plan[iso]);
  assert.equal(PersonSchedule.formatPersonScheduleText({ name: 'Mara Beispiel', title: 'Woche 14.12. bis 19.12.', rows: week }), [
    'Schichtplan Mara Beispiel', 'Woche 14.12. bis 19.12.', 'Mo 14.12. 09:00–14:00 (5:00 h)', 'Di 15.12. Urlaub', 'Mi 16.12. –', 'Do 17.12. –', 'Fr 18.12. –', 'Sa 19.12. –', '', '1 Schicht · 5:00 h',
  ].join('\n'));
  const month = PersonSchedule.buildPersonScheduleRows(PersonSchedule.buildPersonScheduleDays({ mode: 'month', yearMonth: '2026-12' }), (iso) => plan[iso]);
  const text = PersonSchedule.formatPersonScheduleText({ name: 'Mara Beispiel', title: 'Monat 12/2026', rows: month, skipEmpty: true });
  assert.equal(text, ['Schichtplan Mara Beispiel', 'Monat 12/2026', 'Mo 14.12. 09:00–14:00 (5:00 h)', 'Di 15.12. Urlaub', '', 'Mo 21.12. 13:00–19:10 (6:00 h)', '', '2 Schichten · 11:00 h'].join('\n'));
});

test('the window behind a name shows the schedule first and is wired to the open week', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const app = fs.readFileSync('app.js', 'utf8');
  const live = fs.readFileSync('planning2-live.js', 'utf8');
  const sw = fs.readFileSync('sw.js', 'utf8');
  const dialog = html.slice(html.indexOf('<dialog id="hourBreakdownDialog"'), html.indexOf('</dialog>', html.indexOf('<dialog id="hourBreakdownDialog"')));
  assert.ok(dialog.indexOf('id="personSchedule"') < dialog.indexOf('id="hourBreakdownValues"'));
  for (const id of ['personScheduleWeek', 'personScheduleMonth', 'personScheduleList', 'personScheduleSummary', 'personScheduleShare']) assert.match(dialog, new RegExp(`id="${id}"`));
  assert.match(html, /person-schedule\.js\?v=/);
  assert.match(sw, /"\.\/person-schedule\.js"/);
  assert.match(live, /window\.WochenplanHours\?\.open\(hours\.dataset\.hoursPerson,iso\(d\)\.slice\(0,7\),\{weekStartIso:openWeek\?iso\(openWeek\[0\]\):''\}\)/);
  // Namen und Texte kommen nur über textContent in die Seite.
  const render = app.slice(app.indexOf('function renderPersonSchedule()'), app.indexOf('async function sharePersonSchedule()'));
  assert.doesNotMatch(render, /innerHTML/);
  assert.match(app, /navigator\.share\(\{ text \}\)/);
  assert.match(app, /navigator\.clipboard\.writeText\(text\)/);
});
