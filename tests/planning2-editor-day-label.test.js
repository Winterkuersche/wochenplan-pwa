const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'planning2-live.js'), 'utf8');

test('shift editor shows the day as weekday and German date', () => {
  const start = source.indexOf('function formatPlanning2EditorDay(');
  assert.notEqual(start, -1);
  const context = {};
  vm.createContext(context);
  vm.runInContext(source.slice(start, source.indexOf('\n', start)), context);
  assert.equal(context.formatPlanning2EditorDay('2026-12-01'), 'Di 01.12.');
  assert.equal(context.formatPlanning2EditorDay('2026-12-05'), 'Sa 05.12.');
  assert.equal(context.formatPlanning2EditorDay('2027-01-01'), 'Fr 01.01.');
  assert.equal(context.formatPlanning2EditorDay('kaputt'), 'kaputt');
  assert.match(source, /editorSub'\)\.textContent=formatPlanning2EditorDay\(dayIso\)/);
});
