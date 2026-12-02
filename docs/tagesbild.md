# Tagesbild

Seit V9.20.0. Im Wochenplan öffnet ein Tipp auf den Tageskopf (z. B. „Di 01.12 ›“)
das Tagesbild: eine Zeitleiste von 8:55 bis 19:10 mit einem Balken pro eingeplanter
Person. Es dient dazu, die Besetzung eines Tages auf einen Blick zu sehen.

- **Besetzung:** Der oberste Streifen zeigt, wie viele Personen gleichzeitig da sind.
  Grün = genug, gelb = eine Person zu wenig, rot = niemand. Vor 9:00 genügt der Öffner.
- **Rote Bänder** markieren die Zeiten, die auch der Tageshinweis im Raster meldet
  (gleiche Regel: `evaluateResolvedDayCoverage`).
- **Farben der Balken:** grün = Früh, violett = Spät, blau = ganzer Tag, gestreift = Sonderzeit.
- **Darunter:** wer Urlaub hat, krank ist oder frei hat.

Das Tagesbild liest nur. Es ändert keine Schicht und speichert nichts.

Technik: Aufbereitung und HTML in `planning2-day-timeline.js` (ohne DOM- und
Speicherzugriff, getestet in `tests/planning2-day-timeline.test.js`), Öffnen und
Schließen in `planning2-live.js`.
