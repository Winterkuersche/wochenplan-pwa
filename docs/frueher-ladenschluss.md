# Früherer Ladenschluss an einzelnen Tagen

Für Tage wie Heiligabend oder Silvester lässt sich im **Tagesbild** (Tag im Planungskopf antippen)
ein früherer Ladenschluss einstellen: volle Stunden von 12:00 bis 18:00 Uhr oder „normal (19:00 Uhr)“.

## Wirkung

- Die Besetzungsprüfung verlangt zwei Personen nur bis zur eingestellten Uhrzeit.
- Der 19:10-Abschluss wird an diesem Tag nicht verlangt.
- Der 08:55-Öffner bleibt Pflicht.
- Tageskopf: „✓ Besetzung · bis 14:00“ bzw. bei Lücken zusätzlich „schließt 14:00“.
- Das Tagesbild zeigt den Besetzungsstreifen nur bis zur Schließzeit.
- Die Einstellung lässt sich mit „Rückgängig“ zurücknehmen und erscheint lesbar im Änderungsverlauf.

## Speicherung

Im Plan (`wochenplan_plan_v10`) als optionales Feld:

```json
"dayClosings": { "2026-12-24": "14:00" }
```

Das Feld wird nur geschrieben, wenn es mindestens einen Sondertag gibt. Bestehende Pläne und
Sicherungen bleiben unverändert und lassen sich weiter einlesen; ältere App-Versionen ignorieren
das Feld. Ungültige Werte werden beim Laden verworfen.

## Nicht betroffen

- Schichtzeiten: Sie werden nicht automatisch gekürzt. Für den Tag trägt man passende Zeiten ein.
- Monatsansicht, Übersicht, MEP-Tabelle und Druck prüfen bzw. zeigen wie bisher.
- „Woche kopieren“ übernimmt die Einstellung nicht, weil sie an einem Datum hängt.
