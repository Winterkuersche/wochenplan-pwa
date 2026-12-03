const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const index = fs.readFileSync('index.html', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const live = fs.readFileSync('planning2-live.js', 'utf8');
const liveCss = fs.readFileSync('planning2-live.css', 'utf8');
const legacyWeekView = fs.readFileSync('week-view.js', 'utf8');
const targeted = fs.readFileSync('planning2-targeted-suggestions.js', 'utf8');

function sectionMarkup(id) {
  const start = index.indexOf(`<section id="${id}"`);
  assert.notEqual(start, -1, `${id} must exist`);
  const end = index.indexOf('</section>', start);
  return index.slice(start, end + 10);
}

test('normal app loads Planning 2 as its visible Wochenplan section and boots without duplicate auto-start', () => {
  const week = sectionMarkup('weekView');
  assert.match(week, /id="planning2View"/);
  assert.match(week, /id="grid"/);
  assert.match(index, /planning2-live\.js[^]*app\.js/);
  assert.match(app, /if \(view === "week"\) \{[^]*?Planning2Live\?\.mount\(\);[^]*?\}/);
  assert.doesNotMatch(live, /mountPlanning2\(\);\s*\}\)\(\)/);
  assert.match(live, /window\.Planning2Live=\{mount:mountPlanning2,render\}/);
});

test('Planning 2 overlays and toast are inside the shared CSS host scope', () => {
  const week = sectionMarkup('weekView');
  assert.match(liveCss, /^#weekView\s*\{/);
  assert.doesNotMatch(liveCss, /^#planning2View\s*\{/);
  for (const id of ['editorOverlay', 'targetedSuggestionsOverlay', 'candidateDebugOverlay', 'toast']) {
    assert.match(week, new RegExp(`id=\"${id}\"`));
  }
});

test('all established navigation targets remain wired and returning to week remounts Planning 2', () => {
  for (const [button, view] of [
    ['btnViewMonthEl', 'month'], ['btnViewDayEl', 'day'],
    ['btnViewOverviewEl', 'overview'], ['btnViewMepEl', 'mep'], ['btnViewWeekEl', 'week']
  ]) {
    assert.match(app, new RegExp(`if \\(${button}\\)[^]*?uiState\\.currentView = "${view}"`));
  }
  assert.match(app, /weekViewEl\.classList\.toggle\("hidden", view !== "week"\)/);
  assert.match(app, /Planning2Live\?\.mount\(\)/);
});

test('Planning 2 live uses only productive adapter data and publishes saves to the host app', () => {
  assert.match(live, /createPlanning2DataAdapter\(localStorage\)/);
  assert.match(live, /planning2Data\.readMaster\(\)/);
  assert.match(live, /planning2Data\.readPlan\(\)/);
  assert.match(live, /WochenplanPlanning\.save\(plan,expectedPlan\)/);
  assert.doesNotMatch(live, /planning2Data\.savePlan\(/);
  assert.match(live, /planning2:plan-saved/);
  assert.match(app, /addEventListener\("planning2:plan-saved"/);
  assert.match(app, /addEventListener\("planning2:plan-saved"[^]*?state = refreshed\.state[^]*?renderAllViews\(\)/);
  assert.doesNotMatch(live, /readPlan\([^)]*planning2_preview/);
});

test('month changes are persisted before Planning 2 reads the shared productive plan', () => {
  assert.match(
    app,
    /if \(view === "week"\) \{[^]*?flushPendingAutoSave\(\);[^]*?Planning2Live\?\.mount\(\);[^]*?\}/
  );
});

test('overview resolves plan entries directly from the shared application state', () => {
  assert.match(
    app,
    /function getResolvedEntryForEmployeeOnIso\(emp, isoDate\) \{[^]*?schedule: state\.schedule,[^]*?absences: state\.absences/
  );
  assert.match(
    app,
    /function buildOverviewWeekPlannerTable\(weekDays, employees\) \{[^]*?getResolvedEntryForEmployeeOnIso\(emp, day\.iso\)/
  );
});

test('the old weekly planner is gone; only the shared shift dialog remains in week-view.js', () => {
  assert.doesNotMatch(index, /id="legacyWeekView"|id="weekTableBody"|id="weekMobileCards"/);
  assert.doesNotMatch(legacyWeekView, /function (renderWeekView|renderWeekTable|renderWeekMobileCards|createWeekSelect|openWeekMobileSelectDialog)\(/);
  assert.doesNotMatch(app, /legacyWeekViewEl|weekTableBodyEl|weekWarningsEl/);
  // Monat und Tagesansicht nutzen weiterhin den Schichtdialog aus dieser Datei.
  for (const name of ['openShiftDialog', 'openShiftDialogForSelectValue', 'applyWeekSelection', 'getWeekSelectValueForDay', 'buildWeekSelectClass', 'shiftIsoDateByDays']) {
    assert.match(legacyWeekView, new RegExp(`function ${name}\\(`), `${name} fehlt`);
  }
  assert.match(index, /week-view\.js/);
});

test('normal render remains fast while explicit targeted suggestions and baseline stay available', () => {
  const renderStart = live.indexOf('function render()');
  const bindingsStart = live.indexOf("document.getElementById('weeks').onclick", renderStart);
  const renderBody = live.slice(renderStart, bindingsStart);
  assert.doesNotMatch(renderBody, /generatePlanning2CandidateEvaluation\(/);
  assert.doesNotMatch(renderBody, /generatePlanning2MutationPackages\(/);
  assert.match(live, /openPlanning2TargetedSuggestions/);
  assert.match(live, /applyPlanning2TargetedSuggestion/);
  assert.match(live, /createMonthlyPlanBaseline/);
});

test('integrated targeted suggestions receive the complete existing A-D pipeline explicitly', () => {
  const registration = live.match(/createPlanning2TargetedSuggestionService\(\{[^]*?\}\)/)?.[0] || '';
  assert.match(registration, /generateCandidates:generatePlanning2CandidateEvaluation/);
  assert.match(registration, /generatePackages:generatePlanning2MutationPackages/);
  assert.match(registration, /rankCandidates:rankPlanning2Candidates/);
  assert.match(registration, /rankPackages:rankPlanning2MutationPackages/);
  assert.match(registration, /simulatePackage:simulatePlanning2MutationPackage/);
  assert.match(live, /generatePlanning2EmptyDayCandidates/);
  assert.match(live, /generatePlanning2ExistingShiftMutationEvaluation/);
  assert.match(targeted, /data-targeted-loading/);
  assert.match(live, /Keine fachlich validen internen Vorschläge/);
});

test('integrated week hides duplicate legacy controls and obsolete transfer UI', () => {
  assert.match(app, /viewMetaLineEl\.classList\.add\("hidden"\)/);
  assert.match(app, /btnResetWeekEl\.classList\.add\("hidden"\)/);
  assert.doesNotMatch(index, /An Planung 2 übergeben/);
  assert.match(live, /⚠ 08:55 fehlt/);
});

test('integrated targeted service executes a real request with callable A-D dependencies', () => {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      id, hidden: false, innerHTML: '', textContent: '', value: '', dataset: {},
      classList: { add() {}, remove() {}, contains() { return false; } },
      setAttribute() {}, querySelectorAll() { return []; }
    });
    return elements.get(id);
  };
  const storage = new Map();
  const context = vm.createContext({
    console, Date, Math, JSON, setTimeout, clearTimeout, encodeURIComponent, decodeURIComponent,
    document: {
      getElementById: element,
      querySelectorAll() { return []; },
      addEventListener() {},
      body: { dataset: {} }
    },
    localStorage: {
      getItem(key) { return storage.get(key) ?? null; },
      setItem(key, value) { storage.set(key, value); }
    },
    addEventListener() {},
    CustomEvent: class CustomEvent {},
    confirm() { return true; }
  });
  context.window = context;

  const dependencies = [
    'holidays.js', 'time-utils.js', 'employee-availability.js', 'shift-rules.js',
    'date-utils.js', 'shift-utils.js', 'status-utils.js', 'contract-models.js',
    'absences.js', 'planning2-domain-helpers.js', 'planning2-carryover.js',
    'planning2-mutation-packages.js', 'planning2-targeted-suggestions.js',
    'planning2-data-adapter.js', 'vacation-utils.js', 'day-resolution.js',
    'monthly-plan-baselines.js'
  ];
  for (const filename of dependencies) {
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  }

  vm.runInContext(`
    globalThis.__targetedCalls = {};
    const originalFactory = Planning2TargetedSuggestions.createPlanning2TargetedSuggestionService;
    Planning2TargetedSuggestions.createPlanning2TargetedSuggestionService = dependencies => {
      for (const key of ['generateCandidates', 'generatePackages', 'rankCandidates', 'rankPackages', 'simulatePackage']) {
        if (typeof dependencies[key] !== 'function') throw new TypeError(key + ' is not callable');
        const original = dependencies[key];
        globalThis.__targetedCalls[key] = 0;
        dependencies[key] = (...args) => {
          globalThis.__targetedCalls[key] += 1;
          return original(...args);
        };
      }
      const service = originalFactory(dependencies);
      globalThis.__integratedTargetedService = service;
      return service;
    };
  `, context);
  vm.runInContext(live, context, { filename: 'planning2-live.js' });

  const result = vm.runInContext(`__integratedTargetedService.request({
    days: [{
      isoDate: '2026-09-07',
      resolvedEntries: [],
      coverage: { ok: false, gaps: [{ kind: 'understaffing', start: 540, end: 720, required: 2 }] }
    }],
    employees: []
  }, {
    isoDate: '2026-09-07',
    gap: { kind: 'understaffing', start: 540, end: 720, required: 2, missingPeople: 2 }
  })`, context);

  assert.equal(Array.isArray(result.suggestions), true);
  assert.equal(context.__targetedCalls.generateCandidates, 1);
  assert.equal(context.__targetedCalls.generatePackages, 1);
  assert.equal(context.__targetedCalls.rankCandidates, 1);
  assert.equal(context.__targetedCalls.rankPackages, 1);
  assert.equal(typeof context.__integratedTargetedService.request, 'function');
});

test('productive UI derives red week tabs from the existing coverage and carryover facts', () => {
  assert.match(live, /function getPlanning2WeekWarningFacts[^]*?buildPlanning2OptimizationContext/);
  assert.match(live, /warnings=getPlanning2RelevantWarningFacts\(context\)/);
  assert.match(live, /weekFacts\[i\]\.hasOpenWarnings\?'hasProblems'/);
  assert.match(liveCss, /\.weeks button\.hasProblems/);
  assert.match(liveCss, /\.weeks button\.hasProblems\.on/);
});

test('productive suggestion controls are centrally paused without deleting the A-D implementation', () => {
  assert.match(live, /let PLANNING2_SUGGESTIONS_ENABLED=false/);
  assert.doesNotMatch(live, /planningSuggestionsToggle/);
  assert.doesNotMatch(fs.readFileSync(__dirname + '/../index.html', 'utf8'), /planningSuggestionsToggle|Vorschläge auf Abruf/);
  assert.doesNotMatch(live, /PLANNING2_SUGGESTIONS_ENABLED=(?!false)/);
  const renderStart = live.indexOf('function render()');
  const renderEnd = live.indexOf("document.getElementById('weeks').onclick", renderStart);
  const renderBody = live.slice(renderStart, renderEnd);
  assert.match(renderBody, /PLANNING2_SUGGESTIONS_ENABLED&&\(result\.gaps/);
  assert.match(live, /createPlanning2TargetedSuggestionService/);
  assert.match(live, /generateCandidates:generatePlanning2CandidateEvaluation/);
  assert.match(live, /simulatePackage:simulatePlanning2MutationPackage/);
});

test('compact persisted baseline change view remains mobile-first and human-readable', () => {
  const week = sectionMarkup('weekView');
  assert.match(week, /<details id="baselineChanges"/);
  assert.match(week, /Änderungen seit Festschreibung/);
  assert.match(live, /listMonthlyPlanBaselineChanges/);
  assert.match(live, /Keine Änderungen seit Festschreibung/);
  assert.match(live, /Geändert:/);
  assert.match(liveCss, /\.baselineChangeItem/);
  assert.doesNotMatch(week, /<table[^>]+baselineChanges/);
});

test('central relevant-warning aggregation keeps clean weeks normal and flags existing warnings', () => {
  const start = live.indexOf('function getPlanning2RelevantWarningFacts');
  assert.notEqual(start, -1);
  let depth = 0;
  let opened = false;
  let source = '';
  for (let index = start; index < live.length; index += 1) {
    source += live[index];
    if (live[index] === '{') { depth += 1; opened = true; }
    if (live[index] === '}' && opened && --depth === 0) break;
  }
  const context = vm.createContext({});
  vm.runInContext(`${source};this.relevant=getPlanning2RelevantWarningFacts`, context);
  const applicableFreeDay = hasRegularFreeDay => ({ evaluation:{ freeDay:{ isApplicable:true, hasRegularFreeDay } } });
  const clean = context.relevant({ days:[{isoDate:'2026-09-07',coverage:{ok:true}}], carryoverProblems:[], employees:[applicableFreeDay(true)] });
  assert.equal(clean.length, 0);
  const coverageWarning = context.relevant({ days:[{isoDate:'2026-09-07',coverage:{ok:false,reason:'Unterbesetzung'}}], carryoverProblems:[], employees:[applicableFreeDay(true)] });
  assert.deepEqual(Array.from(coverageWarning, warning => warning.kind), ['coverage']);
  const carryoverWarning = context.relevant({ days:[{isoDate:'2026-09-07',coverage:{ok:true}}], carryoverProblems:[{morningIso:'2026-09-07'}], employees:[applicableFreeDay(true)] });
  assert.deepEqual(Array.from(carryoverWarning, warning => warning.kind), ['carryover']);
  const existingFreeDayWarning = context.relevant({ days:[{isoDate:'2026-09-07',coverage:{ok:true}}], carryoverProblems:[], employees:[applicableFreeDay(false)] });
  assert.deepEqual(Array.from(existingFreeDayWarning, warning => warning.kind), ['free-day']);
});

test('changed cells keep only their triangle while concrete warning facts drive problem outlines', () => {
  assert.doesNotMatch(liveCss, /\.cell\.changed\s*\{[^}]*box-shadow/);
  assert.match(liveCss, /\.cell\.problem\s*\{[^}]*box-shadow/);
  assert.match(live, /changed\?' changed'/);
  assert.match(live, /changed\?'<span class="changeMark" aria-label="Vom Basisplan geändert">△<\/span>'/);
  assert.match(live, /getPlanning2CellWarningFacts\(activeFacts\.warnings,dayIso,e\.id\)/);
});

test('work cells receive a time-based visual tone while non-work cells keep their status classes', () => {
  const start = live.indexOf('function planning2ShiftTone');
  const end = live.indexOf('\nfunction cell', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const context = vm.createContext({});
  vm.runInContext(`${live.slice(start, end)};this.tone=planning2ShiftTone`, context);

  assert.equal(context.tone({ start:'09:00', end:'14:00' }), 'shift--early');
  assert.equal(context.tone({ start:'08:55', end:'16:00' }), 'shift--early');
  assert.equal(context.tone({ start:'14:00', end:'19:00' }), 'shift--late');
  assert.equal(context.tone({ start:'12:00', end:'19:10' }), 'shift--late');
  assert.equal(context.tone({ start:'09:00', end:'19:00' }), 'shift--full');
  assert.equal(context.tone({ start:'08:55', end:'19:10' }), 'shift--full');
  assert.equal(context.tone({ start:'11:00', end:'16:00' }), 'shift--middle');
  assert.match(live, /\['shift',planning2ShiftTone\(times\)\]/);
  assert.match(live, /resolved\.type==='vacation'[^]*return\['U','Urlaub','abs'\]/);
  assert.match(live, /resolved\.type==='sick'[^]*return\['K','Krank','abs'\]/);
  assert.match(live, /resolved\.type==='off'&&e[^]*return\['Frei','AG-Frei','off'\]/);
});

test('shift tones have subtle light and dark colors without replacing problem or change indicators', () => {
  for (const tone of ['early', 'late', 'full', 'middle']) {
    assert.match(liveCss, new RegExp(`\\.cell\\.shift--${tone}\\{background:`));
  }
  assert.match(liveCss, /@media\(prefers-color-scheme:dark\)[^]*\.cell\.shift--early\{background:/);
  assert.match(liveCss, /@media\(prefers-color-scheme:dark\)[^]*\.cell\.shift--late\{background:/);
  assert.match(liveCss, /\.cell\.problem\{box-shadow:inset 0 0 0 2px #d69b2d\}/);
  assert.match(liveCss, /\.changeMark\{color:#9a6300/);
});

test('cell problem facts only map warnings that identify the concrete employee and day', () => {
  const start = live.indexOf('function getPlanning2CellWarningFacts');
  assert.notEqual(start, -1);
  let depth = 0, opened = false, source = '';
  for (let index = start; index < live.length; index += 1) {
    source += live[index];
    if (live[index] === '{') { depth += 1; opened = true; }
    if (live[index] === '}' && opened && --depth === 0) break;
  }
  const context = vm.createContext({});
  vm.runInContext(`${source};this.cellWarnings=getPlanning2CellWarningFacts`, context);
  const warnings = [
    { kind:'coverage', isoDate:'2026-09-08', source:{ reason:'generic day warning' } },
    { kind:'coverage', isoDate:'2026-09-08', source:{ gaps:[{ employeeIds:['b'] }] } },
    { kind:'carryover', isoDate:'2026-09-09', source:{ expectedEmployeeId:'a', actualEmployeeIds:['c'] } },
    { kind:'free-day', employeeId:'a', source:{} }
  ];
  assert.deepEqual(Array.from(context.cellWarnings(warnings, '2026-09-08', 'a')), []);
  assert.deepEqual(Array.from(context.cellWarnings(warnings, '2026-09-08', 'b'), item => item.kind), ['coverage']);
  assert.deepEqual(Array.from(context.cellWarnings(warnings, '2026-09-09', 'a'), item => item.kind), ['carryover']);
  assert.deepEqual(Array.from(context.cellWarnings(warnings, '2026-09-09', 'c'), item => item.kind), ['carryover']);
});

test('editor shortcut menus remain touchable button controls and baseline detail has dark contrast', () => {
  const week = sectionMarkup('weekView');
  for (const code of ['F3','F4','F5','F6','L3','L4','L5','L6']) {
    assert.match(week, new RegExp(`<button type="button" class="quick" data-quick="${code}">`));
  }
  assert.match(liveCss, /\.quickMenu\[open\]\{z-index:/);
  assert.match(liveCss, /\.quickMenu button\{[^}]*min-height:44px[^}]*touch-action:manipulation/);
  assert.match(liveCss, /baselineDetail\{background:#252b33;color:#edf1f5/);
  assert.match(live, /baselineDetail\.innerHTML='<b>Aktuell<\/b>/);
});

function startupAt(now, oldWeekFrom='2026-09-01') {
  const stored={weekFrom:oldWeekFrom,schedule:{'2026-09-01':{a:{code:'F4'}}}};
  const before=JSON.stringify(stored);
  const ctx=vm.createContext({
    Date:class extends Date { constructor(...args){super(...(args.length?args:[now]));} },
    getTestPlan:()=>structuredClone(stored),
    document:{getElementById:()=>({hidden:false})},render(){}
  });
  const helpers=['monday','weeks'].map(name=>live.split('\n').find(line=>line.startsWith('function '+name+'('))).join('\n');
  const mount=live.slice(live.indexOf('function mountPlanning2(){'),live.indexOf('planning2Data.watchMasterChanges'));
  vm.runInContext("let d=new Date(2026,8,1),activeWeek=0,mounted=false;const pad=n=>String(n).padStart(2,'0'),iso=x=>x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate());"+helpers+mount,ctx);
  ctx.mountPlanning2();
  assert.equal(JSON.stringify(stored),before,'Opening must not change saved plan dates or shifts');
  return ctx;
}

test('week startup uses today instead of an old saved plan range',()=>{
  const ctx=startupAt('2026-10-28T08:00:00');
  assert.equal(vm.runInContext('iso(d)',ctx),'2026-10-01');
  assert.equal(vm.runInContext('iso(weeks()[activeWeek][0])',ctx),'2026-10-26');
});

test('week startup handles Sunday, year boundaries and leap day',()=>{
  for(const [now,month,start] of [
    ['2026-11-01T08:00:00','2026-11-01','2026-10-26'],
    ['2027-01-01T08:00:00','2027-01-01','2026-12-28'],
    ['2028-02-29T08:00:00','2028-02-01','2028-02-28']
  ]){
    const ctx=startupAt(now);
    assert.equal(vm.runInContext('iso(d)',ctx),month);
    assert.equal(vm.runInContext('iso(weeks()[activeWeek][0])',ctx),start);
  }
});

test('returning to the week view retains manual navigation until restart',()=>{
  const ctx=startupAt('2026-10-28T08:00:00');
  vm.runInContext('d=new Date(2027,0,1);activeWeek=2',ctx);
  ctx.mountPlanning2();
  assert.equal(vm.runInContext('iso(d)',ctx),'2027-01-01');
  assert.equal(vm.runInContext('activeWeek',ctx),2);
  const restarted=startupAt('2026-10-28T08:00:00');
  assert.equal(vm.runInContext('iso(d)',restarted),'2026-10-01');
});
