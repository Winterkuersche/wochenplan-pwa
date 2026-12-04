const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const live = fs.readFileSync('planning2-live.js', 'utf8');
const panel = fs.readFileSync('collaboration-panel.js', 'utf8');
const css = fs.readFileSync('planning2-live.css', 'utf8');

function extract(name) {
  const start = live.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} fehlt`);
  let depth = 0, open = false;
  for (let i = start; i < live.length; i++) {
    if (live[i] === '{') { depth++; open = true; }
    else if (live[i] === '}' && --depth === 0 && open) return live.slice(start, i + 1);
  }
  throw new Error(name);
}

// Wochen mit frei erfundenen Personen. „days“ beschreibt, was die echte Auswertung liefern würde.
function weekFacts({ days, people = [], carryoverProblems = [] }) {
  const context = vm.createContext({
    d: new Date('2026-12-01T12:00:00'),
    iso: (day) => day,
    resolvePlanDay: () => null,
    isPlanning2Gfb: () => false,
    getPlanning2GfbMonthStatus: () => ({}),
    getPlanning2GfbMonthStatusesByIsoDate: () => ({}),
    resolvedShiftTimes: (entry) => (entry && entry.start ? entry : null),
    buildPlanning2OptimizationContext: () => ({
      days: days.map((day) => ({ isoDate: day.iso, resolvedEntries: day.entries, coverage: { ok: day.ok, gaps: [] } })),
      employees: people.map((person) => ({
        employeeId: person.id,
        evaluation: { isGfb: false, differenceMinutes: person.diff, freeDay: { isApplicable: false, hasRegularFreeDay: true } },
      })),
      carryoverProblems,
    }),
  });
  vm.runInContext(`${extract('getPlanning2RelevantWarningFacts')};${extract('getPlanning2WeekWarningFacts')};this.run=()=>getPlanning2WeekWarningFacts({}, [], ${JSON.stringify(days.map((day) => day.iso))}, null)`, context);
  return context.run();
}

const shift = { start: '09:00', end: '14:00' };

test('a week turns red only when a planned day has a staffing gap', () => {
  const gap = weekFacts({ days: [{ iso: '2026-12-01', entries: [shift, null], ok: false }, { iso: '2026-12-02', entries: [shift, shift], ok: true }] });
  assert.equal(gap.hasStaffingProblem, true);

  const fine = weekFacts({ days: [{ iso: '2026-12-01', entries: [shift, shift], ok: true }] });
  assert.equal(fine.hasStaffingProblem, false);
});

test('a day nobody is planned for yet does not turn the week red', () => {
  const unplanned = weekFacts({ days: [{ iso: '2026-12-21', entries: [null, null], ok: false }, { iso: '2026-12-22', entries: [{ type: 'vacation' }, null], ok: false }] });
  assert.equal(unplanned.hasStaffingProblem, false);
  // Der Hinweis selbst bleibt in der Liste, damit beim Planen nichts untergeht.
  assert.equal(unplanned.listWarnings.filter((warning) => warning.kind === 'coverage').length, 2);
});

test('hour deviations alone neither colour the week nor fill the hint box', () => {
  const facts = weekFacts({ days: [{ iso: '2026-12-01', entries: [shift, shift], ok: true }], people: [{ id: 'a', diff: 60 }, { id: 'b', diff: -180 }, { id: 'c', diff: 0 }] });
  assert.equal(facts.hasStaffingProblem, false);
  assert.deepEqual(Array.from(facts.listWarnings), []);
  // Für andere Auswertungen bleiben die Abweichungen erhalten.
  assert.equal(facts.warnings.filter((warning) => warning.kind === 'hours').length, 2);
});

test('a missing 08:55 opener on a planned day counts as a staffing problem', () => {
  const facts = weekFacts({ days: [{ iso: '2026-12-01', entries: [shift, shift], ok: true }], carryoverProblems: [{ morningIso: '2026-12-01' }] });
  assert.equal(facts.hasStaffingProblem, true);
  assert.equal(facts.listWarnings.length, 1);
});

test('the hint box hides itself when it has nothing to say and the tile counts the same hints', () => {
  const render = extract('renderPlanning2Warnings');
  assert.match(render, /warnings=facts\?\.listWarnings\|\|\[\]/);
  assert.match(render, /getElementById\('planningWarnings'\)\.hidden=!warnings\.length/);
  assert.match(live, /probs=activeFacts\.listWarnings\.length;/);
  // Ohne diese Regel bleibt der leere Kasten trotz „hidden“ sichtbar (andere Regeln setzen display).
  assert.match(css, /#weekView \.planningWarnings\[hidden\] \{ display:none !important; \}/);
});

test('hour differences are coloured in the table instead', () => {
  const context = vm.createContext({ pad: (n) => String(n).padStart(2, '0'), hm: (n) => `${Math.floor(n / 60)}:${String(Math.abs(n) % 60).padStart(2, '0')}` });
  vm.runInContext(`${extract('formatPlanning2Difference')};${extract('planning2EmployeeStatsHtml')};this.stats=planning2EmployeeStatsHtml`, context);
  const normal = (differenceMinutes) => context.stats({}, { isGfb: false, actualMinutes: 1800 + differenceMinutes, targetMinutes: 1800, differenceMinutes });
  assert.match(normal(60), /class="difference over">\+1:00</);
  assert.match(normal(-200), /class="difference under">−3:20</);
  assert.match(normal(0), /class="difference even">±0:00</);
  assert.match(context.stats({}, { isGfb: true }, { gfbMonthActualMinutes: 2370, gfbMonthLimitMinutes: 2580, gfbMonthRemainingMinutes: 210 }), /class="difference">3:30 frei</);
  for (const tone of ['over', 'under', 'even']) assert.match(css, new RegExp(`\\.difference\\.${tone}\\{color:#`));
});

test('the header stays quiet while everything is fine', () => {
  assert.match(panel, /el\("sharedPlanNotice"\)\.classList\.toggle\("hidden",!status\.selected\|\|\(status\.mode==="synced"&&status\.branch\?\.can_edit!==false\)\);/);
  assert.match(panel, /el\("btnSharedProposalOverview"\)\.classList\.toggle\("hidden", !pending\.length\);/);
  assert.doesNotMatch(live, /Änderung\(en\)/);
});

test('the shift window stays readable in dark mode', () => {
  // Die hellen Grundregeln stehen außerhalb des verschachtelten Blocks; die dunklen müssen danach kommen.
  const base = css.indexOf('#weekView .editorBalance{display:flex');
  const dark = css.indexOf('@media(prefers-color-scheme:dark){#weekView .editorBalance{background:#252b33;color:#edf1f5');
  assert.ok(base > -1 && dark > base, 'dunkle Regel für die Stundenbilanz fehlt oder steht zu früh');
  assert.match(css.slice(dark), /#weekView \.editorFavorites button\{background:#252b33;color:#cfe1f7/);
  assert.match(css, /#weekView #editorOverlay #specialWorkEditor>summary\{[^}]*font-size:12px;font-weight:800\}/);
});
