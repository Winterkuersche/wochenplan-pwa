const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const calendar = require('../vacation-calendar.js');

const employees = [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }, { id: 'c', name: 'Cem' }];
const wish = (id, employeeId, from, to) => ({ id, employeeId, employeeName: employeeId.toUpperCase(), from, to });
const plain = (value) => JSON.parse(JSON.stringify(value));

test('wishes of the chosen year become vacation, other years stay out', () => {
  const data = { title: '', printNames: {}, requests: [
    wish('1', 'a', '2027-03-01', '2027-03-06'),
    wish('2', 'b', '2026-08-03', '2026-08-08'),
    wish('3', 'c', '2027-12-28', '2028-01-02')
  ] };
  const plan = calendar.planApproval({ data, employees, year: 2027 });
  assert.deepEqual(plain(plan.create.map((item) => [item.employeeId, item.from, item.to])), [['a', '2027-03-01', '2027-03-06'], ['c', '2027-12-28', '2028-01-02']]);
  assert.equal(plan.create[0].name, 'Anna', 'der aktuelle Name aus dem Team wird gezeigt');
  assert.equal(plan.already.length, 0);
  assert.equal(plan.skipped.length, 0);
});

test('nothing is overwritten: existing vacation, sickness and planned shifts are left alone', () => {
  const data = { title: '', printNames: {}, requests: [
    wish('same', 'a', '2027-05-03', '2027-05-08'),
    wish('inside', 'a', '2027-06-02', '2027-06-03'),
    wish('partial', 'b', '2027-07-05', '2027-07-17'),
    wish('sick', 'c', '2027-02-02', '2027-02-06'),
    wish('shift', 'c', '2027-01-04', '2027-01-09'),
    wish('gone', 'x', '2027-09-01', '2027-09-05')
  ] };
  const absences = [
    { id: '1', employeeId: 'a', type: 'vacation', from: '2027-05-03', to: '2027-05-08' },
    { id: '2', employeeId: 'a', type: 'vacation', from: '2027-06-01', to: '2027-06-06' },
    { id: '3', employeeId: 'b', type: 'vacation', from: '2027-07-10', to: '2027-07-12' },
    { id: '4', employeeId: 'c', type: 'sick', from: '2027-02-01', to: '2027-02-03' }
  ];
  const schedule = {
    '2027-01-05': { c: { type: 'shift', start: '09:00', end: '14:00' } },
    // Gespiegelter Urlaub im Plan ist keine Schicht.
    '2027-05-04': { a: { type: 'vacation' } }
  };
  const plan = calendar.planApproval({ data, absences, schedule, employees, year: 2027 });
  assert.equal(plan.create.length, 0);
  assert.deepEqual(plain(plan.already.map((item) => item.requestId)), ['same', 'inside']);
  assert.deepEqual(plain(plan.skipped.map((item) => [item.requestId, item.reason])), [
    ['shift', 'in dem Zeitraum sind schon Schichten geplant'],
    ['sick', 'überschneidet sich mit einer Krankmeldung'],
    ['partial', 'überschneidet sich mit eingetragenem Urlaub'],
    ['gone', 'Person ist nicht mehr im Team']
  ]);
});

test('another person in the same period does not block a wish', () => {
  const data = { title: '', printNames: {}, requests: [wish('1', 'a', '2027-03-01', '2027-03-06')] };
  const absences = [{ id: '1', employeeId: 'b', type: 'vacation', from: '2027-03-01', to: '2027-03-06' }];
  const schedule = { '2027-03-02': { b: { type: 'shift' } } };
  assert.equal(calendar.planApproval({ data, absences, schedule, employees, year: 2027 }).create.length, 1);
  assert.equal(calendar.planApproval({ data: undefined, employees, year: 2027 }).create.length, 0);
});

test('the adoption is offered in the planning tab and saves through the app rules', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const panel = fs.readFileSync(path.join(__dirname, '..', 'vacation-calendar-panel.js'), 'utf8');
  const planning = html.indexOf('id="vacationPlanningPanel"');
  assert.ok(html.indexOf('id="vacationApprovalOpen"') > planning);
  assert.ok(html.indexOf('id="vacationApprovalUndo"') > planning);
  assert.match(panel, /replaceAbsenceCoverage\(next, item\.employeeId, item\.from, item\.to, "vacation", ""\)/);
  assert.match(panel, /if \(!saveAppState\(\)\) \{ state\.absences = before\.absences; state\.schedule = before\.schedule;/);
  assert.match(panel, /absenceSignature\(\) !== approvalUndo\.after/);
});
