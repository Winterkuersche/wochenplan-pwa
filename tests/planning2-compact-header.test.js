const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('week view keeps the plan grid close to the top on phones', () => {
  const html = read('index.html');
  const view = html.slice(html.indexOf('id="planning2View"'), html.indexOf('</section>', html.indexOf('id="planning2View"')));
  const position = (needle) => {
    const index = view.indexOf(needle);
    assert.notEqual(index, -1, `${needle} fehlt`);
    return index;
  };
  // Rückgängig sitzt neben der Monatsnavigation statt in einer eigenen Zeile.
  assert.match(view, /<div class="nav"><button id="planningUndo"[^>]*aria-label="Letzte Änderung rückgängig"[^>]*disabled>/);
  assert.doesNotMatch(view, /planningActions/);
  // Selten gebrauchte Festschreibung steht unter dem Raster.
  assert.ok(position('id="baselineBar"') > position('id="grid"'));
  assert.ok(position('id="baselineChanges"') > position('id="grid"'));
  // Tageshinweise und Wochenauswahl bleiben über dem Raster.
  assert.ok(position('id="planningWarnings"') < position('id="grid"'));
  assert.ok(position('id="weeks"') < position('id="planningFeedbackSlot"'));
  assert.ok(position('id="planningFeedbackSlot"') < position('id="grid"'));
  assert.doesNotMatch(view, /PROTOTYP|Produktive Plandaten/);
});

test('phone styles keep the views in one row and messages off the grid', () => {
  const styles = read('styles.css');
  const live = read('planning2-live.css');
  assert.match(styles, /body #viewSwitch \{ flex-wrap: nowrap;/);
  assert.match(live, /#weekView \.planningFeedbackSlot \.toast \{ position:absolute; bottom:4px;/);
  assert.doesNotMatch(live, /planningFeedbackSlot \.toast \{[^}]*position:fixed/);
});
