const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const styles = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

test('vacation view starts with the overview, the yearly wish calendar follows', () => {
  const view = html.slice(html.indexOf('id="dayView"'), html.indexOf('id="weekView"'));
  const overview = view.indexOf('<h2>Urlaubsübersicht</h2>');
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
