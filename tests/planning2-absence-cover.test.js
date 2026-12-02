const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function build(input) {
  const context = {};
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read('planning2-absence-cover.js'), context);
  return JSON.parse(JSON.stringify(context.Planning2AbsenceCover.buildPlanning2CoverCandidates(input)));
}

test('people with open weekly hours come first, GFB next, over-target after that', () => {
  const list = build({ shiftMinutes: 300, people: [
    { id: 'over', name: 'Über', remainingMinutes: 0 },
    { id: 'gfb', name: 'Gfb', isGfb: true, remainingMinutes: 1490 },
    { id: 'little', name: 'Wenig', remainingMinutes: 300 },
    { id: 'much', name: 'Viel', remainingMinutes: 720 },
    { id: 'part', name: 'Teil', remainingMinutes: 120 }
  ] });
  assert.deepEqual(list.map((item) => item.id), ['much', 'little', 'gfb', 'part', 'over']);
  assert.deepEqual(list.map((item) => item.status), ['fits', 'fits', 'fits', 'over', 'over']);
  assert.equal(list[0].text, 'Noch 12:00 h offen diese Woche');
  assert.equal(list[2].text, 'Noch 24:50 h im Monat frei');
  assert.equal(list[3].text, 'Noch 2:00 h offen, danach 3:00 h über Soll');
  assert.equal(list[4].text, 'Soll schon erreicht, danach 5:00 h über Soll');
});

test('availability limits block a person and a last free day is pointed out', () => {
  const list = build({ shiftMinutes: 240, people: [
    { id: 'blocked', name: 'Gesperrt', remainingMinutes: 900, availabilityNote: 'Laut Verfügbarkeit erst ab 12:00' },
    { id: 'lastFree', name: 'Letzter', remainingMinutes: 900, freeDaysLeft: 1 },
    { id: 'free', name: 'Frei', remainingMinutes: 600, freeDaysLeft: 3 },
    { id: 'gfb', name: 'Gfb', isGfb: true, remainingMinutes: 100, freeDaysLeft: 1 }
  ] });
  assert.deepEqual(list.map((item) => item.id), ['free', 'lastFree', 'gfb', 'blocked']);
  assert.deepEqual(list[1].notes, ['Einziger freier Tag der Woche']);
  assert.equal(list[2].status, 'over');
  assert.equal(list[2].text, 'Monatsgrenze würde um 2:20 h überschritten');
  assert.deepEqual(list[2].notes, [], 'GFB hat keine Regel zum freien Tag');
  assert.equal(list[3].status, 'blocked');
  assert.equal(list[3].text, 'Laut Verfügbarkeit erst ab 12:00');
});

test('an empty or missing list yields no candidates', () => {
  assert.deepEqual(build({ shiftMinutes: 300, people: [] }), []);
  assert.deepEqual(build(), []);
});

test('cover search opens only for sickness that removes a planned shift', () => {
  const live = read('planning2-live.js');
  const html = read('index.html');
  assert.match(live, /type==='K'&&!editing\.onCommit&&!editing\.plan&&!isPlanning2ProposalEditor\(\)/);
  assert.match(live, /coverRequest\?\.lost\.length\)openPlanning2Cover\(coverRequest\)/);
  assert.match(live, /applyPlanning2ManualShift\(plan,employee\.id,item\.dayIso,item\.entry,\{requireEmpty:true,employee\}\)/);
  assert.match(html, /id="coverOverlay" class="overlay hidden"/);
  assert.ok(html.indexOf('./planning2-absence-cover.js') < html.indexOf('./planning2-live.js'));
  assert.match(read('sw.js'), /"\.\/planning2-absence-cover\.js"/);
});
