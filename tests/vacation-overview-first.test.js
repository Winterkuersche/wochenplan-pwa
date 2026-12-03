const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const styles = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

test('vacation view starts with the overview, the yearly wish calendar follows', () => {
  const view = html.slice(html.indexOf('id="dayView"'), html.indexOf('id="weekView"'));
  const overview = view.indexOf('id="vacationOverviewHeading"');
  const table = view.indexOf('id="vacationTable"');
  const calendar = view.indexOf('class="vacationCalendarPanel"');
  assert.ok(overview > -1 && table > overview, 'Übersicht fehlt');
  assert.ok(calendar > table, 'Jahreskalender muss nach der Übersicht stehen');
  assert.equal(view.split('id="vacationTableBody"').length, 2, 'Tabelle darf nur einmal vorkommen');
  assert.ok(view.indexOf('id="vacationCalendarPreview"') > calendar);
});

test('overview keeps name and remaining days visible on phones', () => {
  const block = styles.slice(styles.indexOf('/* Urlaubsübersicht am Handy:'));
  assert.match(block, /@media screen and \(max-width: 640px\)/);
  assert.match(block, /#vacationTable td:first-child \{ position: sticky; left: 0;/);
});

test('current year and planning are separate tabs with their own year', () => {
  const view = html.slice(html.indexOf('id="dayView"'), html.indexOf('id="weekView"'));
  const current = view.indexOf('id="vacationCurrentPanel"');
  const planning = view.indexOf('id="vacationPlanningPanel" role="tabpanel" aria-labelledby="vacationTabPlanning" hidden');
  assert.ok(current > -1 && planning > current);
  assert.ok(view.indexOf('id="vacationTable"') > current && view.indexOf('id="vacationTable"') < planning);
  assert.ok(view.indexOf('class="vacationCalendarPanel"') > planning);
  assert.match(view, /id="vacationYearPrev"[^>]*aria-label="Vorheriges Jahr"/);
  assert.match(view, /id="vacationYearNext"[^>]*aria-label="Nächstes Jahr"/);
});

test('overview year starts in the current calendar year and can be changed', () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(__dirname, '..', 'day-view.js'), 'utf8');
  const start = source.indexOf('let vacationViewYearOverride = null;');
  const end = source.indexOf('function setVacationViewTab(');
  let rendered = 0;
  // Ein geöffneter Januar des Folgejahres darf die Übersicht nicht mehr umschalten.
  const context = { state: { activeMonth: '2031-01', weekFrom: '2031-01-06' }, renderDayView: () => { rendered += 1; } };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  const thisYear = new Date().getFullYear();
  assert.equal(context.getVacationViewYear(), thisYear);
  assert.equal(context.setVacationViewYear(thisYear + 1), true);
  assert.equal(context.getVacationViewYear(), thisYear + 1);
  assert.equal(rendered, 1);
  assert.equal(context.setVacationViewYear(1800), false);
  assert.equal(context.setVacationViewYear('x'), false);
  assert.equal(context.getVacationViewYear(), thisYear + 1);
  assert.equal(context.describeVacationViewYear(2026, 2026), 'laufendes Jahr');
  assert.equal(context.describeVacationViewYear(2027, 2026), 'nächstes Jahr');
  assert.equal(context.describeVacationViewYear(2025, 2026), 'Vorjahr');
  assert.equal(context.describeVacationViewYear(2030, 2026), '');
});

test('the long print preview is collapsed until it is needed', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const section = html.slice(html.indexOf('<details id="vacationCalendarPreviewSection"'), html.indexOf('</details>', html.indexOf('<details id="vacationCalendarPreviewSection"')));
  assert.match(section, /^<details id="vacationCalendarPreviewSection" class="vacationCalendarPreviewSection">\s*<summary>Druckvorschau anzeigen<\/summary>/);
  assert.match(section, /id="vacationCalendarPreview"/);
  // Blattzahl und Jahreshinweis bleiben sichtbar, auch wenn die Vorschau zu ist.
  assert.ok(html.indexOf('id="vacationCalendarPageCount"') < html.indexOf('id="vacationCalendarPreviewSection"'));
  assert.ok(html.indexOf('id="vacationCalendarYearNote"') < html.indexOf('id="vacationCalendarPreviewSection"'));
});
