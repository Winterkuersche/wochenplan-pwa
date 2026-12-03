# Urlaub: Wünsche als genehmigten Urlaub übernehmen

Seit V9.24.0. Reiter „Urlaub“ → „Planung“ → „Wünsche als Urlaub übernehmen“.

- „Übernahme prüfen“ zeigt zuerst, was passieren würde: wie viele Wünsche des gewählten
  Kalenderjahres eingetragen werden, welche schon eingetragen sind und welche
  ausgelassen werden, jeweils mit Grund.
- Ausgelassen wird ein Wunsch, wenn er sich mit vorhandenem Urlaub oder einer
  Krankmeldung überschneidet, wenn in dem Zeitraum schon Schichten geplant sind oder die
  Person nicht mehr im Team ist. Es wird nie etwas überschrieben.
- „Jetzt übernehmen“ trägt die Wünsche als Urlaub ein. Die Wünsche selbst bleiben
  erhalten (für den Jahreskalender). Erneutes Übernehmen legt nichts doppelt an.
- „Übernahme rückgängig machen“ stellt den Stand davor wieder her, solange danach keine
  Abwesenheit geändert wurde.
- Einzelne Urlaube ändert man danach im Reiter „Laufendes Jahr“ (Stift/Papierkorb).

Technik: Auswahl in `vacation-calendar.js` (`planApproval`, getestet in
`tests/vacation-approval.test.js`), Ablauf in `vacation-calendar-panel.js`. Eingetragen
wird über `replaceAbsenceCoverage`, wie beim manuellen Urlaub.
