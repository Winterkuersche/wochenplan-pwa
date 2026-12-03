const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} fehlt`);
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') depth -= 1;
    if (depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`${name} ist unvollständig`);
}

test('vacation ranges escape ids and text from stored data', () => {
  const context = {
    state: { absences: [] },
    getVacationEntriesForEmployeeFromAbsences: () => [
      { id: '"><img src=x onerror=alert(1)>', from: '2026-01-05', to: '2026-01-06' }
    ],
    formatVacationRange: () => '<b>05.01.</b>'
  };
  vm.createContext(context);
  vm.runInContext(extractFunction(read('month-engine.js'), 'escapeHtml'), context);
  vm.runInContext(extractFunction(read('day-view.js'), 'renderVacationRangesForEmployee'), context);
  const html = context.renderVacationRangesForEmployee({ id: '"><script>alert(1)</script>' });
  assert.ok(!html.includes('<img'), 'Eintrags-ID wird als HTML eingesetzt');
  assert.ok(!html.includes('<script'), 'Mitarbeiter-ID wird als HTML eingesetzt');
  assert.ok(!html.includes('<b>'), 'Zeitraumtext wird als HTML eingesetzt');
  assert.ok(html.includes('&lt;b&gt;05.01.&lt;/b&gt;'));
});

test('employee names and roles are escaped wherever they are written as HTML', () => {
  for (const file of ['week-view.js', 'day-view.js']) {
    const source = read(file);
    assert.doesNotMatch(source, /\$\{emp\.name \|\| "—"\}/, `${file}: Name ungeschützt in HTML`);
    assert.doesNotMatch(source, /\$\{emp\.roleKey \|\| "-"\}/, `${file}: Rolle ungeschützt in HTML`);
  }
  // Der alte Wochenplaner ist ausgebaut: week-view.js schreibt keine Namen mehr als HTML.
  assert.doesNotMatch(read('week-view.js'), /emp\.name/);
  assert.equal((read('day-view.js').match(/escapeHtml\(emp\.name \|\| "—"\)/g) || []).length, 1);
});

test('escapeHtml is loaded before the views that use it', () => {
  const index = read('index.html');
  const engine = index.indexOf('./month-engine.js');
  assert.ok(engine > -1 && engine < index.indexOf('./day-view.js') && engine < index.indexOf('./week-view.js'));
});
