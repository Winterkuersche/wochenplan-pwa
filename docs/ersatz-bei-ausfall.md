# Ersatz bei Ausfall

Seit V9.22.0. Wird im Schichtdialog „Krank“ gespeichert und fällt dadurch mindestens
eine geplante Arbeitsschicht weg, öffnet sich danach „Ersatz für …“.

- Angeboten werden nur Personen, die an dem Tag frei sind: kein Eintrag, kein Urlaub,
  nicht krank, kein Feiertag.
- Reihenfolge: zuerst wer noch offene Wochenstunden hat (meiste zuerst), dann GFB mit
  freien Monatsstunden, danach wer über das Soll käme. Wochen- und Monatsstunden sind
  nicht vergleichbar, deshalb stehen GFB hinter Teilzeit mit offenen Stunden.
- Hinweise in der Zeile: „Einziger freier Tag der Woche“; wer laut hinterlegter
  Verfügbarkeit nicht kann, steht ohne Knopf am Ende.
- „Übernehmen“ trägt dieselbe Schicht bei der Person ein. Es gelten die normalen
  Speicherregeln, die z. B. den Beginn 08:55 anpassen können. „Rückgängig“ nimmt nur
  den Ersatz zurück, die Krankmeldung bleibt.
- Bei mehreren Krankheitstagen geht es Tag für Tag („Nächster Tag“), höchstens 14 Tage.
- „Später“ schließt ohne Änderung. Im Vorschlagsmodus öffnet sich das Fenster nicht.

Technik: Reihenfolge und Texte in `planning2-absence-cover.js` (getestet in
`tests/planning2-absence-cover.test.js`), Ablauf in `planning2-live.js`
(`collectPlanning2LostShifts`, `openPlanning2Cover`, `applyPlanning2Cover`).
