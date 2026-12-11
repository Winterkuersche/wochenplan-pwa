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

test('phones show four days, full names on up to two lines and a compact hours line', () => {
  const css = fs.readFileSync('planning2-live.css', 'utf8');
  const start = css.indexOf('@media (max-width:480px) {\n    #weekView { --p2-name:94px;');
  assert.notEqual(start, -1, 'Handy-Layout fehlt');
  const phone = css.slice(start, css.indexOf('\n  }', start));
  // Vier Tagesspalten teilen sich die Breite neben der Namensspalte.
  assert.match(phone, /--p2-day:max\(60px, calc\(\(100vw - 30px - var\(--p2-name\)\) \/ 4\)\)/);
  assert.match(phone, /#weekView \.days \{ grid-template-columns:repeat\(6, var\(--p2-day\)\); \}/);
  assert.match(phone, /#weekView \.cell \{ width:auto; min-width:0;/);
  assert.match(phone, /#weekView \.personName \{ white-space:normal;[^}]*-webkit-line-clamp:2;/);
  // Im Tageskopf ersetzt ein Warnzeichen das lange Wort.
  assert.match(phone, /#weekView \.checkLong \{ display:none; \}/);
  assert.match(phone, /#weekView \.checkShort \{ display:inline; \}/);
});

test('role and hours share one tappable line that opens the hours account', () => {
  const css = fs.readFileSync('planning2-live.css', 'utf8');
  assert.match(preview, /class="hoursDetailButton" data-hours-person="'\+escapePlanning2Html\(e\.id\)\+'" aria-label="Schichtplan und Stundenkonto dieser Person"><span class="role">'\+escapePlanning2Html\(e\.roleKey\|\|'-'\)\+'<\/span>'\+planning2EmployeeStatsHtml/);
  // Die ganze Namenszelle bleibt Tippfläche, auch wenn die Zeile selbst flach ist.
  assert.match(css, /#weekView \.hoursDetailButton::after \{ content:""; position:absolute; inset:0; \}/);
  assert.match(css, /#weekView \.person \{ position:sticky; \}/);
});

test('the day header keeps the full wording for screen readers and wide screens', () => {
  const start = preview.indexOf('function planning2DayCheckHtml(');
  const source = preview.slice(start, preview.indexOf('\nfunction ', start + 10));
  const html = new Function('escapePlanning2Html', `${source};return planning2DayCheckHtml`)((value) => String(value).replace(/</g, '&lt;'));
  assert.equal(html('Unterbesetzung · 13:00–19:10'), '<span class="checkLong">Unterbesetzung · </span><span class="checkShort" aria-hidden="true">⚠ </span>13:00–19:10');
  assert.equal(html('✓ Besetzung'), '✓ Besetzung');
  assert.equal(html('<b>'), '&lt;b>');
});
