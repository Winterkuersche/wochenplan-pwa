const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const styles = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

test('collapsed team cards show only name, role and weekly target on phones', () => {
  const block = styles.slice(styles.indexOf('/* Team am Handy:'));
  assert.match(block, /@media \(max-width: 430px\)/);
  // Eintritt (4.) und Austritt (5.) erscheinen erst nach dem Aufklappen.
  assert.match(block, /\.teamRowPrimary > \.teamField:nth-child\(4\),\s*\.teamRow:has\(> \.teamRowDetails\[hidden\]\) \.teamRowPrimary > \.teamField:nth-child\(5\) \{ display: none; \}/);
  // Jede Regel gilt nur für eingeklappte Karten; aufgeklappt bleibt alles wie bisher.
  const selectors = block.split('\n').filter((line) => line.includes('.teamRow'));
  assert.ok(selectors.length >= 8);
  selectors.forEach((line) => assert.ok(line.includes('.teamRow:has(> .teamRowDetails[hidden])'), line));
  // Beschriftungen bleiben für Vorleseprogramme erhalten.
  assert.doesNotMatch(block, /teamFieldLabel \{ display: none/);
});

test('team card field order matches the phone layout', () => {
  const order = ['Eintritt', 'Austritt'].map((label) => app.indexOf(`Label.textContent = "${label}"`));
  assert.ok(order[0] > 0 && order[0] < order[1]);
  assert.match(app, /detailPanel\.hidden = expandedTeamEmployeeId !== emp\.id;/);
});
