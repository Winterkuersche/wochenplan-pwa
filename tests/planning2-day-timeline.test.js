const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function load() {
  const context = { globalThis: null };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read('planning2-day-timeline.js'), context);
  return context.Planning2DayTimeline;
}

const people = [
  { name: 'Spät', type: 'shift', start: '14:00', end: '19:10' },
  { name: 'Früh', type: 'shift', start: '08:55', end: '14:00' },
  { name: 'Mitte', type: 'shift', start: '10:00', end: '15:00' },
  { name: 'Weg', type: 'vacation' },
  { name: 'Krank', type: 'sick' },
  { name: 'Frei', type: 'off' },
  { name: 'Kaputt', type: 'shift', start: '15:00', end: '09:00' }
];

test('day timeline orders people by start and groups absences', () => {
  const model = load().buildPlanning2DayTimelineModel({ people, gaps: [] });
  assert.deepEqual(Array.from(model.rows, (row) => row.name), ['Früh', 'Mitte', 'Spät']);
  assert.deepEqual(Array.from(model.rows, (row) => row.bars[0].kind), ['early', 'early', 'late']);
  assert.deepEqual(JSON.parse(JSON.stringify(model.absentGroups)), [
    { label: 'Urlaub', names: ['Weg'] },
    { label: 'Krank', names: ['Krank'] },
    { label: 'Frei', names: ['Frei', 'Kaputt'] }
  ]);
  assert.equal(model.axisStart, 535);
  assert.equal(model.axisEnd, 1150);
  assert.equal(model.rows[0].bars[0].left, 0);
  assert.equal(model.rows[2].bars[0].left + model.rows[2].bars[0].width, 100);
});

test('staffing strip counts people and treats the opener as enough before 9:00', () => {
  const model = load().buildPlanning2DayTimelineModel({ people, gaps: [] });
  const strip = Array.from(model.staffing, (item) => [item.start, item.end, item.count, item.level]);
  assert.deepEqual(strip, [[535, 540, 1, 'ok'], [540, 600, 1, 'single'], [600, 900, 2, 'ok'], [900, 1150, 1, 'single']]);
});

test('empty days and gaps are reported without bars', () => {
  const api = load();
  const model = api.buildPlanning2DayTimelineModel({ people: [{ name: 'Frei', type: 'off' }], gaps: [{ start: 540, end: 1140 }, { start: 5, end: 5 }] });
  assert.equal(model.rows.length, 0);
  assert.deepEqual(Array.from(model.staffing, (item) => item.level), ['none']);
  assert.deepEqual(Array.from(model.gaps, (gap) => gap.label), ['9:00–19:00']);
  const html = api.renderPlanning2DayTimelineHtml(model);
  assert.match(html, /Zu wenig besetzt: 9:00–19:00/);
  assert.match(html, /noch niemand eingeplant/);
});

test('special work outside opening hours widens the axis and names are escaped', () => {
  const api = load();
  const model = api.buildPlanning2DayTimelineModel({ people: [
    { name: '<b>Eva</b>', type: 'shift', start: '09:00', end: '13:00', special: { start: '07:30', end: '08:30' } }
  ], gaps: [] });
  assert.equal(model.axisStart, 420);
  assert.deepEqual(Array.from(model.rows[0].bars, (bar) => bar.kind), ['early', 'special']);
  const html = api.renderPlanning2DayTimelineHtml(model);
  assert.ok(!html.includes('<b>Eva</b>'));
  assert.ok(html.includes('&lt;b&gt;Eva&lt;/b&gt;'));
});

test('day headers open the timeline and the module is loaded before the grid', () => {
  const live = read('planning2-live.js');
  const html = read('index.html');
  assert.match(live, /<div class="day" data-day-timeline="'\+iso\(x\)\+'" role="button" tabindex="0"/);
  assert.match(live, /openPlanning2DayTimeline\(dayHead\.dataset\.dayTimeline\)/);
  assert.match(html, /id="dayTimelineOverlay" class="overlay hidden"/);
  assert.ok(html.indexOf('./planning2-day-timeline.js') < html.indexOf('./planning2-live.js'));
  assert.match(read('sw.js'), /"\.\/planning2-day-timeline\.js"/);
});
