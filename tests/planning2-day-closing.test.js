const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { loadScripts } = require('./test-helpers');

const live = fs.readFileSync('planning2-live.js', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const storage = fs.readFileSync('app-storage.js', 'utf8');

function extractFrom(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} fehlt`);
  let depth = 0, open = false;
  for (let i = start; i < source.length; i++) {
    if (source[i] === '{') { depth++; open = true; }
    else if (source[i] === '}' && --depth === 0 && open) return source.slice(start, i + 1);
  }
  throw new Error(name);
}

const pad = (n) => String(n).padStart(2, '0');
const planner = vm.createContext({
  pad,
  hm: (m) => Math.floor(Math.max(0, m) / 60) + ':' + pad(Math.max(0, m) % 60),
  mins: (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; },
  resolvedShiftTimes: (entry) => (entry?.type === 'shift' ? { start: entry.start, end: entry.end } : null),
});
vm.runInContext(`${extractFrom(live, 'planning2DayCloseMinutes')};${extractFrom(live, 'evaluateResolvedDayCoverage')};this.api={planning2DayCloseMinutes,evaluateResolvedDayCoverage}`, planner);
const { planning2DayCloseMinutes, evaluateResolvedDayCoverage } = planner.api;
const shift = (start, end) => ({ type: 'shift', start, end });

test('a day closing at 14:00 is fully staffed with two people until 14:00', () => {
  const day = [shift('08:55', '14:00'), shift('09:00', '14:00'), null];
  const normal = evaluateResolvedDayCoverage(day);
  assert.equal(normal.ok, false, 'ohne Sondertag fehlt der Nachmittag');
  assert.match(normal.reason, /14:00–19:10/);

  const early = evaluateResolvedDayCoverage(day, 14 * 60);
  assert.equal(early.ok, true);
  assert.equal(early.reason, '✓ Besetzung · bis 14:00');
  assert.equal(early.closeMinutes, 840);
});

test('gaps before the early closing time are still reported', () => {
  const result = evaluateResolvedDayCoverage([shift('08:55', '14:00'), shift('12:30', '14:00')], 14 * 60);
  assert.equal(result.ok, false);
  assert.match(result.reason, /9:00–12:30/);
  assert.doesNotMatch(result.reason, /19:/);

  const noOpener = evaluateResolvedDayCoverage([shift('09:00', '13:00'), shift('09:00', '13:00')], 13 * 60);
  assert.equal(noOpener.gaps[0].kind, 'opener', 'der 08:55-Öffner bleibt Pflicht');
});

test('normal days keep the 19:10 closing rule and an unchanged result shape', () => {
  const full = [shift('08:55', '19:10'), shift('09:00', '19:10')];
  assert.deepEqual(JSON.parse(JSON.stringify(evaluateResolvedDayCoverage(full))), { ok: true, reason: '✓ Besetzung', kind: 'ok', start: null, end: null, gaps: [] });
  const noClosing = evaluateResolvedDayCoverage([shift('08:55', '19:00'), shift('09:00', '19:10')]);
  assert.equal(noClosing.ok, false);
  assert.equal(noClosing.gaps.at(-1).end, 1150);
  // Unsinnige Werte fallen auf den Normalfall zurück.
  for (const value of [0, 540, 1140, 2000, NaN, null]) assert.equal(evaluateResolvedDayCoverage(full, value).ok, true);
});

test('only full hours between 10:00 and 18:00 count as an early closing time', () => {
  const map = { '2026-12-24': '14:00', '2026-12-31': '13:00', '2026-12-01': '19:00', '2026-12-02': '14:30', '2026-12-03': 'abc' };
  assert.equal(planning2DayCloseMinutes(map, '2026-12-24'), 840);
  assert.equal(planning2DayCloseMinutes(map, '2026-12-31'), 780);
  for (const day of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']) assert.equal(planning2DayCloseMinutes(map, day), null);
  assert.equal(planning2DayCloseMinutes(undefined, '2026-12-24'), null);
});

test('stored closing times are cleaned on load and only written when there are any', () => {
  const context = vm.createContext({ normalizeIsoDate: (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? String(value) : '') });
  vm.runInContext(`${extractFrom(app, 'normalizeDayClosings')};this.normalize=normalizeDayClosings`, context);
  assert.deepEqual({ ...context.normalize({ '2026-12-24': '14:00', kaputt: '13:00', '2026-12-31': '25:00', '2026-12-30': 14 }) }, { '2026-12-24': '14:00' });
  assert.deepEqual({ ...context.normalize(null) }, {});
  assert.deepEqual({ ...context.normalize(['14:00']) }, {});

  const save = (state) => {
    const ctx = vm.createContext({ state, normalizeMonthlyPlanBaselines: (value) => value || {}, PLAN_KEY: 'plan', saveJson: () => true });
    vm.runInContext(`${extractFrom(storage, 'savePlanData')};this.payload=savePlanData({snapshotOnly:true})`, ctx);
    return ctx.payload;
  };
  const base = { weekFrom: '', weekTo: '', schedule: {}, absences: [], salesByDate: {}, monthlyPlanBaselines: {} };
  assert.equal('dayClosings' in save(base), false, 'bestehende Pläne bleiben unverändert');
  assert.equal('dayClosings' in save({ ...base, dayClosings: {} }), false);
  assert.deepEqual({ ...save({ ...base, dayClosings: { '2026-12-24': '14:00' } }).dayClosings }, { '2026-12-24': '14:00' });
  assert.match(storage, /dayClosings: undo\.before\.dayClosings\n/, 'Rückgängig stellt auch den Ladenschluss zurück');
});

test('the day picture ends at the early closing time', () => {
  const { Planning2DayTimeline } = loadScripts(['planning2-day-timeline.js']);
  const people = [{ name: 'Mara Beispiel', type: 'shift', start: '08:55', end: '14:00' }, { name: 'Jonas Muster', type: 'shift', start: '09:00', end: '14:00' }];
  const early = Planning2DayTimeline.buildPlanning2DayTimelineModel({ people, gaps: [], closeMinutes: 840 });
  assert.equal(early.axisEnd, 840);
  assert.equal(early.closeMinutes, 840);
  assert.equal(early.staffing.at(-1).end, 840);
  assert.ok(early.staffing.every((segment) => segment.level === 'ok'));
  const normal = Planning2DayTimeline.buildPlanning2DayTimelineModel({ people, gaps: [] });
  assert.equal(normal.axisEnd, 1150);
  assert.equal(normal.staffing.at(-1).level, 'none');
});

test('the history names a changed closing time in plain words', () => {
  const { WochenplanProposals } = loadScripts(['collaboration-proposals.js']);
  const path = ['storage', 'wochenplan_plan_v10', 'dayClosings', '2026-12-24'];
  const set = WochenplanProposals.describe({ path, before: null, after: '14:00', before_exists: false, after_exists: true }, []);
  assert.equal(set.length, 1);
  assert.match(set[0], /24\.12\..*Ladenschluss normal → 14:00 Uhr/);
  const whole = WochenplanProposals.describe({ path: path.slice(0, 3), before: { '2026-12-24': '14:00' }, after: null, before_exists: true, after_exists: false }, []);
  assert.match(whole[0], /Ladenschluss 14:00 Uhr → normal/);
});

test('the day picture offers the setting and saves it with undo', () => {
  const setter = extractFrom(live, 'setPlanning2DayClosing');
  assert.match(setter, /saveProductivePlan\(plan,before\)/);
  assert.match(setter, /'Rückgängig',undoPlanning2Change/);
  // Beim Zurückstellen muss ein leeres Objekt gespeichert werden, sonst bleibt der alte Wert im App-Zustand stehen.
  assert.doesNotMatch(setter, /delete plan\.dayClosings;/);
  assert.match(setter, /else delete plan\.dayClosings\[dayIso\];/);
  assert.match(live, /id="dayClosingSelect"/);
  assert.match(live, /buildPlanning2OptimizationContext\(employees,weekDays,resolvedByEmployee,gfbMonthStatuses,gfbMonthStatusesByIsoDate,baselinePlan,new Date\(\),plan\?\.dayClosings\)/);
});
