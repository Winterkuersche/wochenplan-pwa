# Schichtplan einer einzelnen Person

Ein Tipp auf den Namen in der Planung öffnet ein Fenster mit dem **Schichtplan nur dieser Person**
und darunter dem bisherigen **Stundenkonto**.

- **Woche**: die gerade geöffnete Woche, Montag bis Samstag.
- **Monat**: alle Tage des geöffneten Monats außer Sonntagen; neue Wochen sind abgesetzt.
- Je Tag: Schichtzeit und Stunden, „Urlaub“, „Krank“, Feiertag, „Frei“ oder „–“ (nichts geplant).
- Unten stehen Anzahl der Schichten und Stundensumme des gezeigten Zeitraums.
- **Als Text weitergeben** öffnet auf dem Handy das Teilen-Fenster (z. B. für eine Nachricht) oder
  kopiert den Text in die Zwischenablage. In der Monatsfassung fehlen leere Tage, damit der Text
  kurz bleibt.

Die Aufbereitung steckt in `person-schedule.js` (ohne Zugriff auf Seite oder Speicher), die Anzeige
in `app.js` (`renderPersonSchedule`). Es wird nichts gespeichert und nichts an einen Server gesendet;
weitergegeben wird nur, was der Nutzer selbst über das Teilen-Fenster verschickt.
