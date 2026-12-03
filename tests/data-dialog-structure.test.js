const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const panel = fs.readFileSync(path.join(__dirname, '..', 'collaboration-panel.js'), 'utf8');
const selected = html.slice(html.indexOf('id="sharedSelected"'), html.indexOf('id="dataActionMessage"'));
const advancedStart = selected.indexOf('<details id="sharedAdvanced"');
const top = selected.slice(0, advancedStart);
const advanced = selected.slice(advancedStart);

test('everyday items stay on top: status, proposals, delegation and history', () => {
  assert.ok(advancedStart > -1);
  const order = ['id="sharedSummary"', 'id="sharedProposalSection"', 'id="sharedDelegation"', 'id="sharedActivity"'].map((id) => top.indexOf(id));
  assert.ok(order.every((index) => index > -1), 'ein Alltagsbereich fehlt oben');
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  for (const id of ['sharedMember', 'sharedGrantFrom', 'sharedGrantTo', 'btnSharedGrant', 'sharedGrants']) assert.match(top, new RegExp(`id="${id}"`));
});

test('rarely used and emergency actions live under one collapsed section', () => {
  assert.match(advanced, /^<details id="sharedAdvanced" class="dataAdvanced"><summary>Verwaltung &amp; Notfall<\/summary>/);
  assert.doesNotMatch(advanced.slice(0, 60), / open/);
  for (const id of ['btnSharedRefresh', 'btnSharedAdopt', 'btnSharedSave', 'sharedCompare', 'btnSharedConfirmSave', 'sharedReason', 'btnSharedPropose',
    'sharedOwner', 'btnSharedInvite', 'sharedSnapshotsSection', 'btnSharedRestore', 'btnSharedArchive']) {
    assert.match(advanced, new RegExp(`id="${id}"`), `${id} fehlt in Verwaltung & Notfall`);
    assert.doesNotMatch(top, new RegExp(`id="${id}"`), `${id} steht noch oben`);
  }
  assert.doesNotMatch(selected, /aria-label="Filialverwaltung"/, 'die Sprungknöpfe sind entfernt');
});

test('the section opens by itself when there is something to do', () => {
  assert.match(panel, /if\(\["compare","attention","offline"\]\.includes\(status\.mode\)\|\|!branch\.can_edit\) el\("sharedAdvanced"\)\.open=true;/);
  assert.match(panel, /el\("sharedDelegation"\)\.classList\.toggle\("hidden",!branch\.owner\);/);
  assert.match(panel, /el\("cloudMessage"\)\.textContent=status\.selected\?"Du bist angemeldet\.":status\.message;/);
});

test('weekly releases are no longer offered; the saved baseline in the planner replaces them', () => {
  assert.doesNotMatch(html, /sharedPublicationsSection|btnSharedPublish|sharedPublishWeek|sharedCanPublish|Wochenfreigabe|Wochenstände freigeben/);
  assert.doesNotMatch(panel, /btnSharedPublish|sharedPublishWeek|sharedCanPublish|sharedPublications|perform\("publish"/);
  // Eine neue Vertretung bekommt das alte Zusatzrecht nie mehr.
  assert.match(panel, /can_publish:false/);
});
