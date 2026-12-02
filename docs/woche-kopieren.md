# Woche kopieren

Seit V9.21.0. Unter dem Wochenraster steht „Diese Woche kopieren …“. Damit lassen
sich die Arbeitsschichten der angezeigten Woche (Mo–Sa) in eine der nächsten acht
Wochen übertragen.

Regeln:

- Kopiert werden nur Arbeitsschichten. Krank, Urlaub und Feiertage der Quellwoche
  werden nicht kopiert, ebenso keine Aushilfen und keine Sonderzeiten.
- In der Zielwoche wird nichts überschrieben. Ist ein Tag dort schon belegt, ein
  Feiertag oder die Person abwesend, wird diese eine Schicht ausgelassen.
- Vor dem Kopieren zeigt der Dialog, wie viele Schichten kopiert und wie viele
  ausgelassen werden.
- Nach dem Kopieren springt die Ansicht in die Zielwoche. „Rückgängig“ nimmt die
  ganze Kopie in einem Schritt zurück.
- Wer nur Vorschläge machen darf, kann keine Woche kopieren.

Technik: Ablauf in `planning2-week-copy.js` (getestet in
`tests/planning2-week-copy.test.js`); die Zellregeln kommen aus
`applyPlanning2ManualShift` mit `requireEmpty`, dieselben wie bei „Mehrfach“.
