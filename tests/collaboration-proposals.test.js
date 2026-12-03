const test=require('node:test'),assert=require('node:assert/strict');
const {loadScripts}=require('./test-helpers');
const model=loadScripts(['collaboration-proposals.js']).WochenplanProposals;
const payload=()=>({storage:{wochenplan_master_v10:{employees:[]},wochenplan_plan_v10:{schedule:{'2026-10-19':{a:{code:'F4',start:'09:00'}}},absences:[]},wochenplan_ui_v10:{}}});
test('empty day containers are unchanged and a new shift can replace one safely',()=>{
 const before=payload(),withEmpty=payload();withEmpty.storage.wochenplan_plan_v10.schedule['2026-10-20']={};
 assert.equal(model.diff(before,withEmpty).length,0);
 const next=payload();next.storage.wochenplan_plan_v10.schedule['2026-10-20']={a:{code:'F5'}};
 const changes=model.diff(before,next);
 assert.equal(model.conflicts(withEmpty,changes).length,0);
 assert.equal(model.apply(withEmpty,changes).storage.wochenplan_plan_v10.schedule['2026-10-20'].a.code,'F5');
 withEmpty.storage.wochenplan_plan_v10.schedule['2026-10-20']={b:{code:'F6'}};
 assert.equal(model.conflicts(withEmpty,changes).length,1);
});
test('partially decided proposals keep stable indices and mark only their open entries',()=>{
 const a=payload(),b=payload();b.storage.wochenplan_plan_v10.schedule['2026-10-19'].a.code='F5';
 b.storage.wochenplan_plan_v10.schedule['2026-10-20']={a:{code:'F6'}};
 const changes=model.diff(a,b);changes[0].decision='accepted';
 const proposal={status:'pending',changes};
 assert.deepEqual(Array.from(model.items(proposal),i=>i.index),[0,1]);assert.equal(model.pending(proposal).length,1);
 assert.equal(model.pending(proposal).some(c=>model.affectsCell(c,'2026-10-19','a')),false);
 assert.equal(model.pending(proposal).some(c=>model.affectsCell(c,'2026-10-20','a')),true);
 assert.equal(model.pending({status:'accepted',changes:[{path:['legacy']}]}).length,0);
});
test('proposal shifts are atomic and ignore device view/week settings',()=>{
 const a=payload(),b=payload();b.storage.wochenplan_plan_v10.weekFrom='2026-10-01';b.storage.wochenplan_ui_v10={currentView:'month'};
 assert.equal(model.diff(a,b).length,0);b.storage.wochenplan_plan_v10.schedule['2026-10-19'].a.code='F5';
 const changes=model.diff(a,b);assert.equal(changes.length,1);assert.equal(changes[0].path.length,5);
 assert.equal(changes[0].before.code,'F4');assert.equal(changes[0].after.code,'F5');
});
test('proposal conflicts include removed ancestors and preserve the latest full plan',()=>{
 const a=payload(),b=payload();b.storage.wochenplan_plan_v10.schedule['2026-10-19'].a.code='F5';const changes=model.diff(a,b);
 const latest=payload();latest.storage.wochenplan_plan_v10.schedule['2026-10-19'].a.start='10:00';
 assert.equal(model.conflicts(latest,changes).length,1);assert.throws(()=>model.apply(latest,changes),/geändert/);
 delete latest.storage.wochenplan_plan_v10.schedule['2026-10-19'];assert.equal(model.conflicts(latest,changes).length,1);
 assert.equal(a.storage.wochenplan_plan_v10.schedule['2026-10-19'].a.code,'F4');
});
test('pending indicators target only affected shifts, new days and absence days',()=>{
 const a=payload(),b=payload();b.storage.wochenplan_plan_v10.schedule['2026-10-20']={a:{code:'F5'}};
 b.storage.wochenplan_plan_v10.absences=[{employeeId:'b',from:'2026-10-21',to:'2026-10-23',type:'vacation'}];
 const changes=model.diff(a,b);
 assert.ok(changes.some(c=>model.affectsCell(c,'2026-10-20','a')));
 assert.ok(changes.some(c=>model.affectsCell(c,'2026-10-22','b')));
 assert.equal(changes.some(c=>model.affectsCell(c,'2026-10-20','b')),false);
 assert.equal(changes.some(c=>model.affectsCell(c,'2026-10-19','a')),false);
});

// --- rebase: eigene Änderungen auf einen neueren Filialstand setzen -------------------
{
  const { loadScripts } = require('./test-helpers');
  const P = loadScripts(['collaboration-proposals.js'], {}).WochenplanProposals;
  const make = (schedule, absences = []) => ({ backupVersion: 2, storage: {
    wochenplan_master_v10: { employees: [{ id: 'one' }] },
    wochenplan_plan_v10: { weekFrom: '2026-10-19', schedule, absences },
    wochenplan_ui_v10: { currentView: 'week' } } });
  const plan = (result) => JSON.parse(JSON.stringify(result.payload.storage.wochenplan_plan_v10));

  test('rebase keeps both sides when they touch different cells', () => {
    const base = make({ d1: { one: { code: 'F4' } } });
    const local = make({ d1: { one: { code: 'F4' } }, d2: { one: { code: 'MINE' } } });
    const remote = make({ d1: { one: { code: 'F4' } }, d3: { one: { code: 'REMOTE' } } });
    const result = P.rebase(base, local, remote);
    assert.equal(result.status, 'merged');
    assert.equal(result.matchesLocal, false);
    assert.deepEqual(plan(result).schedule, { d1: { one: { code: 'F4' } }, d2: { one: { code: 'MINE' } }, d3: { one: { code: 'REMOTE' } } });
    assert.equal(result.payload.storage.wochenplan_ui_v10.currentView, 'week', 'der Filialstand bleibt ein vollständiger Stand');
  });

  test('rebase treats changes the shared plan already contains as done', () => {
    const base = make({ d1: { one: { code: 'F4' } } });
    const remote = make({ d1: { one: { code: 'F4' } }, d2: { one: { code: 'A' } } });
    const local = make({ d1: { one: { code: 'F4' } }, d2: { one: { code: 'A' } }, d3: { one: { code: 'B' } } });
    const result = P.rebase(base, local, remote);
    assert.equal(result.status, 'merged');
    assert.equal(result.matchesLocal, true, 'das Gerät hat schon den zusammengeführten Stand');
    assert.equal(result.changes.length, 1);
    const same = P.rebase(base, remote, remote);
    assert.equal(same.status, 'contained');
    assert.equal(same.matchesLocal, true);
  });

  test('rebase reports a conflict when both sides changed the same shift differently', () => {
    const base = make({ d1: { one: { code: 'F4' } } });
    assert.equal(P.rebase(base, make({ d1: { one: { code: 'F5' } } }), make({ d1: { one: { code: 'F6' } } })).status, 'conflict');
    // Löschen gegen Ändern ist ebenfalls ein Konflikt.
    assert.equal(P.rebase(base, make({ d1: {} }), make({ d1: { one: { code: 'F6' } } })).status, 'conflict');
    // Listen wie Abwesenheiten gelten als Ganzes: zwei verschiedene Änderungen werden nicht geraten.
    const sick = [{ id: 'a', employeeId: 'one', type: 'sick', from: 'd1', to: 'd1' }];
    const vacation = [{ id: 'b', employeeId: 'one', type: 'vacation', from: 'd5', to: 'd5' }];
    assert.equal(P.rebase(make({}), make({}, sick), make({}, vacation)).status, 'conflict');
  });

  test('rebase carries a local deletion and a local absence over to the newer plan', () => {
    const base = make({ d1: { one: { code: 'F4' } }, d2: { one: { code: 'F4' } } });
    const sick = [{ id: 'a', employeeId: 'one', type: 'sick', from: 'd1', to: 'd1' }];
    const local = make({ d1: {}, d2: { one: { code: 'F4' } } }, sick);
    const remote = make({ d1: { one: { code: 'F4' } }, d2: { one: { code: 'L5' } } });
    const result = P.rebase(base, local, remote);
    assert.equal(result.status, 'merged');
    assert.equal(plan(result).schedule.d1?.one, undefined, 'die gelöschte Schicht bleibt gelöscht');
    assert.equal(plan(result).schedule.d2.one.code, 'L5');
    assert.deepEqual(plan(result).absences, sick);
  });
}

// --- describe: lesbare Zeilen für Verlauf und Vergleich -------------------------------
{
  const { loadScripts } = require('./test-helpers');
  const P = loadScripts(['collaboration-proposals.js'], {}).WochenplanProposals;
  const employees = [{ id: 'emp_5', name: 'Beispiel, Berta' }, { id: 'emp_6', name: 'Muster, Max' }];
  const plan = (...rest) => ['storage', 'wochenplan_plan_v10', ...rest];
  const lines = (change) => Array.from(P.describe(change, employees) || ['<null>']);

  test('a shift change reads as weekday, person and times', () => {
    assert.deepEqual(lines({ path: plan('schedule', '2026-11-24', 'emp_5'), before_exists: true, after_exists: true,
      before: { type: 'shift', code: 'FLEX', start: '10:00', end: '16:00' }, after: { type: 'shift', code: 'FLEX', start: '09:00', end: '14:00' } }),
    ['Di 24.11. · Beispiel, Berta · 10:00–16:00 → 09:00–14:00']);
    assert.deepEqual(lines({ path: plan('schedule', '2026-11-24', 'emp_5'), before_exists: false, after_exists: true,
      before: null, after: { type: 'shift', start: '09:00', end: '14:00', specialWork: { start: '07:00', end: '08:00' } } }),
    ['Di 24.11. · Beispiel, Berta · frei → 09:00–14:00 + Sonderzeit 07:00–08:00']);
    assert.deepEqual(lines({ path: plan('schedule', '2026-11-28', 'unknown'), before_exists: true, after_exists: false,
      before: { type: 'external-help', start: '09:00', end: '12:00' }, after: null }),
    ['Sa 28.11. · unknown · Aushilfe 09:00–12:00 → frei']);
  });

  test('a whole day lists only the people whose entry changed', () => {
    const same = { type: 'shift', start: '09:00', end: '13:00' };
    assert.deepEqual(lines({ path: plan('schedule', '2026-11-24'), before_exists: true, after_exists: true,
      before: { emp_5: same, emp_6: same }, after: { emp_5: same, emp_6: { type: 'shift', start: '14:00', end: '19:00' } } }),
    ['Di 24.11. · Muster, Max · 09:00–13:00 → 14:00–19:00']);
  });

  test('technical timestamps disappear, freezing a month is named', () => {
    assert.deepEqual(lines({ path: plan('monthlyPlanBaselines', '2026-11', 'changeTimestamps', '2026-11-24::emp_5'), before_exists: true, after_exists: true, before: 'a', after: 'b' }), []);
    assert.deepEqual(lines({ path: plan('monthlyPlanBaselines', '2026-11', 'entries'), before_exists: true, after_exists: true, before: {}, after: {} }), []);
    assert.deepEqual(lines({ path: plan('monthlyPlanBaselines', '2026-12'), before_exists: false, after_exists: true, before: null, after: {} }), ['Monatsplan 2026-12 festgeschrieben']);
  });

  test('absences, team and other areas get a plain sentence', () => {
    const vacation = { id: '1', employeeId: 'emp_5', type: 'vacation', from: '2026-12-07', to: '2026-12-12' };
    const sick = { id: '2', employeeId: 'emp_6', type: 'sick', from: '2026-12-01', to: '2026-12-01' };
    assert.deepEqual(lines({ path: plan('absences'), before_exists: true, after_exists: true, before: [vacation], after: [sick] }),
      ['Krank · Muster, Max · Di 01.12. eingetragen', 'Urlaub · Beispiel, Berta · Mo 07.12. bis Sa 12.12. entfernt']);
    assert.deepEqual(lines({ path: ['storage', 'wochenplan_master_v10', 'employees'], before_exists: true, after_exists: true,
      before: employees, after: [{ id: 'emp_5', name: 'Beispiel, Berta', target: '20:00' }, { id: 'emp_7', name: 'Neu, Nina' }] }),
    ['Team · Beispiel, Berta geändert', 'Team · Neu, Nina hinzugefügt', 'Team · Muster, Max entfernt']);
    assert.deepEqual(lines({ path: plan('salesByDate', '2026-12-01'), before: 1, after: 2 }), ['Umsatz Di 01.12. geändert']);
    assert.deepEqual(lines({ path: plan('vacationCalendar', 'requests'), before: [], after: [] }), ['Urlaubswünsche geändert']);
    assert.deepEqual(lines({ path: plan('somethingNew') }), ['<null>'], 'Unbekanntes wird weiter ausführlich gezeigt');
    assert.deepEqual(lines({ action: 'grant' }), ['<null>']);
  });
}
