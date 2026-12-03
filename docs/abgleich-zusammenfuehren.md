# Abgleich: zusammenführen statt nachfragen

Seit V9.23.1. Betrifft den gemeinsamen Filialplan (`collaboration.js`).

## Problem

Die Meldung „Gerät und Filialplan unterscheiden sich“ erschien immer dann, wenn das
Gerät eine ungesicherte Änderung hatte und der Filialplan online einen neueren Stand
trug. Das passierte auch mit nur einem Gerät: Speichert der Server eine Änderung, die
Antwort erreicht das Handy aber nicht (Funkloch, App im Hintergrund), kennt das Gerät
den neuen Stand nicht. Jede weitere Änderung galt danach als Konflikt, und der Zustand
blieb hängen, bis er von Hand aufgelöst wurde.

## Verhalten jetzt

Beim Abgleich werden drei Stände verglichen: der zuletzt gemeinsam bekannte Stand, das
Gerät und der Filialplan (`WochenplanProposals.rebase`).

- Änderungen des Geräts, die der Filialplan schon enthält, gelten als erledigt.
- Berühren Gerät und Filialplan verschiedene Stellen, werden beide zusammengeführt. Das
  Gerät erhält den Filialstand plus die eigenen Änderungen und sichert das Ergebnis.
- Ist gerade ein Fenster offen oder ein Eingabefeld aktiv, wartet das Zusammenführen
  bis zum nächsten Abgleich. Bis dahin wird nichts hochgeladen und nichts überschrieben.
- Nur wenn beide dieselbe Stelle unterschiedlich geändert haben, kommt weiter die
  Nachfrage. Eine Schicht (Tag + Person) ist dabei eine Stelle; Listen wie Abwesenheiten
  und Urlaubswünsche gelten jeweils als Ganzes.
- Ohne Bearbeitungsrecht (Vorschlagsmodus) bleibt alles wie bisher.

Vor dem Anwenden wird geprüft, dass jede eigene Änderung im Ergebnis steht. Sonst wird
nicht zusammengeführt, sondern nachgefragt.

Tests: `tests/collaboration-sync.test.js` (Abschnitt „Zusammenführen statt Nachfragen“)
und `tests/collaboration-proposals.test.js` (Abschnitt „rebase“).
