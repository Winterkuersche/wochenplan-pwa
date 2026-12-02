const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function load() {
  const context = {};
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read('planning2-week-copy.js'), context);
  return context.Planning2WeekCopy.copyPlanning2WeekShifts;
}

const shiftDay = (iso, amount) => {
  const date = new Date(iso + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
};
const shift = (start, end) => ({ type: 'shift', start, end });

function run(plan, extra = {}) {
  const absent = extra.absent || {};
  const holidays = extra.holidays || [];
  const blocked = (employee, iso) => holidays.includes(iso) || (absent[employee.id] || []).includes(iso);
  return load()({
    plan,
    employees: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    sourceMondayIso: '2026-11-30',
    targetMondayIso: extra.target || '2026-12-07',
    shiftDay,
    resolve: (current, employee, iso) => {
      if (holidays.includes(iso)) return { type: 'holiday', isHoliday: true };
      if ((absent[employee.id] || []).includes(iso)) return { type: 'vacation' };
      return current.schedule?.[iso]?.[employee.id] ? { type: 'shift' } : { type: 'off' };
    },
    isWorkShift: (entry) => entry?.type === 'shift' && !entry.externalHelp,
    isActiveOn: extra.isActiveOn,
    applyShift: (current, employee, iso, entry) => {
      if (blocked(employee, iso) || current.schedule?.[iso]?.[employee.id]) return { ok: false };
      (current.schedule[iso] ||= {})[employee.id] = { type: 'shift', start: entry.start, end: entry.end };
      return { ok: true };
    }
  });
}

test('copies every work shift to the same weekday of the target week', () => {
  const plan = { schedule: { '2026-11-30': { a: shift('09:00', '13:00') }, '2026-12-05': { b: shift('14:00', '19:00'), c: shift('09:00', '14:00') } } };
  const result = run(plan);
  assert.equal(result.copied, 3);
  assert.equal(result.sourceShifts, 3);
  assert.equal(plan.schedule['2026-12-07'].a.start, '09:00');
  assert.equal(plan.schedule['2026-12-12'].b.end, '19:00');
  assert.equal(plan.schedule['2026-12-12'].c.start, '09:00');
  assert.deepEqual(JSON.parse(JSON.stringify(result.cells[0])), { dayIso: '2026-12-07', employeeId: 'a' });
});

test('never overwrites what is already planned in the target week', () => {
  const plan = { schedule: { '2026-11-30': { a: shift('09:00', '13:00'), b: shift('14:00', '19:00') }, '2026-12-07': { a: shift('15:00', '19:00') } } };
  const result = run(plan);
  assert.equal(result.copied, 1);
  assert.equal(result.skippedOccupied, 1);
  assert.equal(plan.schedule['2026-12-07'].a.start, '15:00');
});

test('leaves out sickness, vacation and holidays on both sides', () => {
  const plan = { schedule: {
    '2026-11-30': { a: shift('09:00', '13:00'), b: shift('09:00', '13:00') },
    '2026-12-01': { a: shift('09:00', '13:00') },
    '2026-12-02': { a: shift('09:00', '13:00') }
  } };
  const result = run(plan, {
    absent: { b: ['2026-11-30'], a: ['2026-12-08'] }, // b war in der Quellwoche abwesend, a ist es in der Zielwoche
    holidays: ['2026-12-09']
  });
  assert.equal(result.sourceShifts, 3, 'Abwesenheit in der Quellwoche zählt nicht als Schicht');
  assert.equal(result.copied, 1);
  assert.equal(result.skippedOccupied, 2);
  assert.deepEqual(Object.keys(plan.schedule['2026-12-07']), ['a']);
  assert.equal(plan.schedule['2026-12-08'], undefined);
  assert.equal(plan.schedule['2026-12-09'], undefined);
});

test('skips external help, people who have left and a copy onto the same week', () => {
  const plan = { schedule: { '2026-11-30': { a: shift('09:00', '13:00'), b: { ...shift('09:00', '13:00'), externalHelp: true } } } };
  const result = run(plan, { isActiveOn: () => false });
  assert.equal(result.copied, 0);
  assert.equal(result.skippedInactive, 1);
  assert.equal(result.sourceShifts, 1);
  assert.equal(run({ schedule: { '2026-11-30': { a: shift('09:00', '13:00') } } }, { target: '2026-11-30' }).copied, 0);
});

test('week copy is wired into the app and available offline', () => {
  const live = read('planning2-live.js');
  const html = read('index.html');
  assert.match(html, /id="openWeekCopy"/);
  assert.match(html, /id="weekCopyOverlay" class="overlay hidden"/);
  assert.ok(html.indexOf('./planning2-week-copy.js') < html.indexOf('./planning2-live.js'));
  assert.match(read('sw.js'), /"\.\/planning2-week-copy\.js"/);
  assert.match(live, /applyPlanning2ManualShift\(targetPlan,employee\.id,dayIso,entry,\{requireEmpty:true,employee\}\)/);
  assert.match(live, /planning2SharedContext\(\)\?\.proposalOnly\)\{toast\('Woche kopieren/);
});
