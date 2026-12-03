const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const preview = fs.readFileSync('planning2-live.js', 'utf8');

test('employee rendering uses a separately constrained and escaped name row', () => {
  assert.match(preview, /class="personNameRow"/);
  assert.match(preview, /class="personName" title="'\+escapedName\+'">'\+escapedName/);
  assert.match(preview, /escapedName=escapePlanning2Html\(e\.name\|\|'—'\)/);
});

test('the GT badge remains conditional and outside the shrinking name', () => {
  assert.match(preview, /<span class="personName"[^>]*>[^<]*<\/span>'\+\(e\.planning2FullDayCandidate===true\?'<span class="fullDayBadge"/);
});

test('name CSS ellipsizes a shrinkable flex item without widening the 104px column', () => {
  const css = fs.readFileSync('planning2-live.css', 'utf8');
  assert.match(css, /grid-template-columns:104px minmax\(0,1fr\)/);
  assert.match(css, /\.personNameRow\{display:flex;align-items:center;min-width:0\}/);
  assert.match(css, /\.personName\{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap/);
  assert.match(css, /\.fullDayBadge\{flex:0 0 auto/);
});
