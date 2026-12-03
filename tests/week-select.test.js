const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScripts } = require('./test-helpers');
const fs = require('node:fs');
const vm = require('node:vm');

class MockElement {
  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.listeners = new Map();
    this.value = '';
    this.disabled = false;
    this.className = '';
    this.textContent = '';
    this.innerHTML = '';
    this.title = '';
    this.dataset = {};
    this.attributes = new Map();
    this.classList = {
      add: () => {},
      remove: () => {},
      toggle: () => false,
      contains: () => false
    };
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  remove() {
    if (!this.parentNode) return;
    const idx = this.parentNode.children.indexOf(this);
    if (idx >= 0) this.parentNode.children.splice(idx, 1);
    this.parentNode = null;
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }

  dispatchEvent(type, event = {}) {
    const handlers = this.listeners.get(type) || [];
    handlers.forEach((handler) => handler({ target: this, ...event }));
  }

  querySelector() {
    return null;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
  getAttribute(name) {
    return this.attributes.get(name) || null;
  }
  focus() {}
}

function buildContext() {
  const elementsById = new Map();
  const body = new MockElement('body');
  const documentListeners = new Map();
  const document = {
    createElement: (tagName) => new MockElement(tagName),
    getElementById: (id) => {
      if (!elementsById.has(id)) elementsById.set(id, new MockElement('div'));
      return elementsById.get(id);
    },
    addEventListener: (type, handler) => {
      if (!documentListeners.has(type)) documentListeners.set(type, []);
      documentListeners.get(type).push(handler);
    },
    dispatchEvent: (type, event = {}) => {
      const handlers = documentListeners.get(type) || [];
      handlers.forEach((handler) => handler(event));
    },
    activeElement: null,
    body
  };

  return loadScripts(['week-view.js'], {
    document,
    window: { addEventListener: () => {} },
    HTMLElement: MockElement,
    alert: () => {},
    confirm: () => true,
    state: { absences: [], schedule: {}, employees: [] },
    getShiftSelectOptions: () => [
      { group: 'Schichten', value: '-', label: '-' },
      { group: 'Schichten', value: 'FO', label: 'FO' },
      { group: 'Abwesenheiten', value: 'K', label: 'K' }
    ],
    isClosingResolvedEntry: () => false,
    getResolvedEntryForEmployeeOnIso: () => ({ type: 'none' }),
    getResolvedStatus: () => null,
    getDialogTypeFromResolvedEntry: () => null,
    getShiftCodeForSelectValue: (value) => value,
    getShiftClassByKey: () => 'free',
    isDialogShift: () => false,
    openShiftDialog: () => {},
    getBlockingTypeForEmployeeOnIso: () => null,
    decideMutationForIsoRange: () => ({ allow: true }),
    buildEarlyShiftEntry: (code) => ({ type: 'shift', code }),
    setShift: () => true,
    setOffDay: () => true,
    setPlanEntry: () => {},
    clearDay: () => {},
    commitPlanChange: () => {},
    subtractRangeFromAbsenceEntry: (entry) => [entry],
    saveAppStateDebounced: () => {},
    renderAllViews: () => {},
    fromIsoDate: () => new Date('2026-03-29T00:00:00Z'),
    toIsoDate: () => '2026-03-29',
    syncVacationScheduleFromAbsences: () => {},
    setAbsence: () => {},
    clearPlanEntry: () => {},
    getPlanEntry: () => null,
    diffMinutesBetweenHHMM: () => 60,
    getExternalHelpBreakDeductionMinutes: () => 0,
    getExternalHelpWorkedMinutes: () => 60,
    normalizePlanTime: (v) => v,
    isAllowedPlanTime: () => true,
    ENTRY_STATUS: { EXTERNAL: 'external', OFF: 'off' },
    getEntryStatus: (entry) => entry?.status || 'empty',
    getShiftRuleByCode: () => ({ entryType: 'shift' }),
    buildLateShiftEntry: () => ({ type: 'shift' }),
    buildFullShiftEntry: () => ({ type: 'shift' }),
    buildFoShiftEntry: () => ({ type: 'shift' }),
    buildFlexibleShiftEntry: () => ({ type: 'shift' }),
    getQuarterPickerValue: () => '08:00',
    addMinutesToHHMM: () => '09:00',
    formatQuarterHourTime: () => '00:00',
    hhmmToMinutes: () => 0,
    minutesToHM: () => '0:00',
    isGfbEmployee: () => false,
    getEmployeePlannedMinutesForWeek: () => 0,
    getEmployeeWeekDifferenceMinutes: () => 0,
    getEmployeeMonthDifferenceMinutes: () => 0,
    isMonthActualManual: () => false,
    getEmployeeTotalMinusMinutes: () => 0,
    getEmployeeMonthContingentRemainingMinutes: () => 0,
    getEmployeeMonthContingentOveruseMinutes: () => 0,
    getDeltaVisualState: () => 'deltaZero',
    getRestOverVisualState: () => 'deltaZero',
    getEmployeeTargetMinutesForWeek: () => 0,
    formatSignedMinutes: () => '0:00',
    getAbsenceTypeMeta: () => ({ invalidRangeMessage: 'x', confirmDeleteMessage: 'x', title: 'x' }),
    getAbsenceTypeFromDialogContext: (v) => (v === 'K' ? 'sick' : 'vacation'),
    pad2: (value) => String(value).padStart(2, '0'),
    // In der App kommt escapeHtml aus month-engine.js (vor week-view.js geladen).
    escapeHtml: (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
  });
}

for (const [code, type] of [['U', 'vacation'], ['K', 'sick']]) {
  for (const [from, to] of [['2026-10-20', '2026-10-23'], ['2026-10-19', '2026-10-22']]) {
    test(`${type} dialog replaces the existing interval when its boundaries are shortened to ${from}–${to}`, () => {
      const ctx = buildContext();
      for (const file of ['date-utils.js', 'absences.js']) {
        vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
      }
      const app = fs.readFileSync('app.js', 'utf8');
      vm.runInContext(app.slice(app.indexOf('function setAbsence('), app.indexOf('\nfunction removeAbsence(')), ctx);
      ctx.resolveDayOverwriteDecision = () => ({ decision: 'allow' });
      ctx.requestOverwriteConfirmation = () => true;
      ctx.clearShiftCoverageForRange = () => {};
      ctx.state.absences = [{ id: 'original', employeeId: 'e1', type, from: '2026-10-19', to: '2026-10-23', note: 'Testnotiz' }];
      ctx.openShiftDialog(code, { emp: { id: 'e1' }, isoDate: '2026-10-21', type: code });
      ctx.document.getElementById('shiftDialogAbsenceFrom').value = from;
      ctx.document.getElementById('shiftDialogAbsenceTo').value = to;
      ctx.document.getElementById('shiftDialogSave').dispatchEvent('click');
      assert.deepEqual(JSON.parse(JSON.stringify(ctx.state.absences.map(entry => [entry.from, entry.to, entry.note]))), [[from, to, 'Testnotiz']]);
    });
  }
}

for (const [code, type] of [['U', 'vacation'], ['K', 'sick']]) {
  for (const removeWhole of [true, false]) {
    test(`${type} ${removeWhole ? 'deletion' : 'trim'} targets the opened interval after an unsaved status change`, () => {
      const ctx = buildContext();
      for (const file of ['date-utils.js', 'absences.js']) vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
      ctx.getShiftRuleByCode = () => ({ entryType: 'absence' });
      const original = { id: 'original', employeeId: 'e1', type, from: '2026-10-19', to: '2026-10-23', note: 'Testnotiz' };
      const other = { ...original, id: 'other', employeeId: 'e2' };
      ctx.state.absences = [original, other];
      let confirmation;
      ctx.confirm = message => { confirmation = message; return removeWhole; };
      ctx.openShiftDialog(code, { emp: { id: 'e1' }, isoDate: '2026-10-21', type: code });
      ctx.document.getElementById('shiftDialogAbsenceType').value = type === 'sick' ? 'vacation' : 'sick';
      ctx.document.getElementById('shiftDialogDelete').dispatchEvent('click');
      const expected = removeWhole ? [other] : [{ ...original, to: '2026-10-20' }, other];
      assert.deepEqual(JSON.parse(JSON.stringify(ctx.state.absences)), expected);
      assert.match(confirmation, type === 'sick' ? /Krankmeldung/ : /Urlaub/);
    });
  }
  test(`${type} deletion refuses an interval changed since the dialog opened`, () => {
    const ctx = buildContext();
    for (const file of ['date-utils.js', 'absences.js']) vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
    ctx.getShiftRuleByCode = () => ({ entryType: 'absence' });
    ctx.state.absences = [{ id: 'original', employeeId: 'e1', type, from: '2026-10-19', to: '2026-10-23', note: '' }];
    const alerts = [];
    ctx.alert = message => alerts.push(message);
    ctx.openShiftDialog(code, { emp: { id: 'e1' }, isoDate: '2026-10-21', type: code });
    ctx.state.absences[0].to = '2026-10-24';
    ctx.document.getElementById('shiftDialogDelete').dispatchEvent('click');
    assert.equal(ctx.state.absences.length, 1);
    assert.equal(ctx.state.absences[0].to, '2026-10-24');
    assert.match(alerts[0], /inzwischen geändert/);
    assert.equal(vm.runInContext('shiftDialogContext !== null', ctx), true);
  });
}

test('clearDayRange aborts entirely when mutation decision denies the range', () => {
  const ctx = buildContext();
  const calls = [];

  ctx.decideMutationForIsoRange = () => ({ allow: false, reason: 'holiday' });
  ctx.clearDay = (...args) => calls.push(['clearDay', ...args]);
  ctx.commitPlanChange = () => calls.push(['commit']);

  const result = ctx.clearDayRange('e1', '2026-12-24', '2026-12-26', { commit: false });

  assert.equal(result, false);
  assert.deepEqual(calls, []);
});

test('vacation day can be changed directly to shift and only that day is removed from absence coverage', () => {
  const ctx = buildContext();
  const calls = [];

  ctx.getWeekSelectValueForDay = () => 'U';
  ctx.getBlockingTypeForEmployeeOnIso = () => 'vacation';
  ctx.setShift = (...args) => {
    calls.push(['setShift', ...args]);
    return true;
  };

  const emp = { id: 'e1' };
  ctx.applyWeekSelection(emp, '2026-04-02', 'FO', ctx.getWeekSelectValueForDay(emp, '2026-04-02'));

  assert.deepEqual(calls[0], ['setShift', 'e1', '2026-04-02', { type: 'shift', code: 'FO' }]);
});

test('vacation day can directly switch to sick absence (other absence type)', () => {
  const ctx = buildContext();
  let openedDialog = false;
  ctx.openShiftDialogForSelectValue = () => {
    openedDialog = true;
    return true;
  };

  const emp = { id: 'e1' };
  ctx.applyWeekSelection(emp, '2026-04-03', 'K', ctx.getWeekSelectValueForDay(emp, '2026-04-03'));

  assert.equal(openedDialog, true);
});

test('vacation day can be cleared with "-" and removes vacation coverage for that day', () => {
  const ctx = buildContext();
  const calls = [];

  ctx.getWeekSelectValueForDay = () => 'U';
  ctx.getBlockingTypeForEmployeeOnIso = () => 'vacation';
  ctx.clearDay = (...args) => calls.push(args);

  const emp = { id: 'e1' };
  ctx.applyWeekSelection(emp, '2026-04-04', '-', ctx.getWeekSelectValueForDay(emp, '2026-04-04'));

  assert.deepEqual(calls[0], ['e1', '2026-04-04']);
});

test('day can be set directly to Frei (FR)', () => {
  const ctx = buildContext();
  const calls = [];

  ctx.setOffDay = (...args) => {
    calls.push(['setOffDay', ...args]);
    return true;
  };

  const emp = { id: 'e1' };
  ctx.applyWeekSelection(emp, '2026-04-05', 'FR', ctx.getWeekSelectValueForDay(emp, '2026-04-05'));

  assert.deepEqual(calls[0], ['setOffDay', 'e1', '2026-04-05']);
});

test('FLEX start change keeps end at or after start', () => {
  const ctx = buildContext();
  ctx.normalizePlanTime = (v) => v;
  ctx.hhmmToMinutes = (v) => {
    const [h, m] = v.split(':').map(Number);
    return (h * 60) + m;
  };
  ctx.addMinutesToHHMM = (v, mins) => {
    const total = ctx.hhmmToMinutes(v) + mins;
    const hour = String(Math.floor(total / 60)).padStart(2, '0');
    const minute = String(total % 60).padStart(2, '0');
    return `${hour}:${minute}`;
  };

  const flexStartHour = ctx.document.getElementById('shiftDialogFlexStartHour');
  const flexStartMinute = ctx.document.getElementById('shiftDialogFlexStartMinute');
  const flexEndHour = ctx.document.getElementById('shiftDialogFlexEndHour');
  const flexEndMinute = ctx.document.getElementById('shiftDialogFlexEndMinute');

  flexStartHour.value = '10';
  flexStartMinute.value = '15';
  flexEndHour.value = '09';
  flexEndMinute.value = '00';
  flexStartHour.dispatchEvent('change');

  assert.equal(flexEndHour.value, '10');
  assert.equal(flexEndMinute.value, '15');
});

test('AH start change keeps end at or after start', () => {
  const ctx = buildContext();
  ctx.normalizePlanTime = (v) => v;
  ctx.hhmmToMinutes = (v) => {
    const [h, m] = v.split(':').map(Number);
    return (h * 60) + m;
  };
  ctx.addMinutesToHHMM = (v, mins) => {
    const total = ctx.hhmmToMinutes(v) + mins;
    const hour = String(Math.floor(total / 60)).padStart(2, '0');
    const minute = String(total % 60).padStart(2, '0');
    return `${hour}:${minute}`;
  };

  const ahStartHour = ctx.document.getElementById('shiftDialogExternalHelpStartHour');
  const ahStartMinute = ctx.document.getElementById('shiftDialogExternalHelpStartMinute');
  const ahEndHour = ctx.document.getElementById('shiftDialogExternalHelpEndHour');
  const ahEndMinute = ctx.document.getElementById('shiftDialogExternalHelpEndMinute');

  ahStartHour.value = '11';
  ahStartMinute.value = '30';
  ahEndHour.value = '10';
  ahEndMinute.value = '15';
  ahStartMinute.dispatchEvent('change');

  assert.equal(ahEndHour.value, '11');
  assert.equal(ahEndMinute.value, '30');
});
