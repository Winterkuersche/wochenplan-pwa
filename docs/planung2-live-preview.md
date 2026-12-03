# Integrierte Planning-2-Vorschau und produktiver Wochenplan

Abgeglichen am 21. Oktober 2026. Planning 2 ist als sichtbarer Wochenplaner
bereits in der normalen App integriert. Eine Vorschauseite ist kein weiterer
persönlicher oder gemeinsamer Arbeitsbereich für die Filiale.

## Frühere Vorschauseite (entfernt)

Bis V9.25.2 lag im Repository eine eigenständige Testseite `planung2-preview.html`
samt Workflow `.github/workflows/planung-2-preview.yml`, der sie in das separate
Repository `Winterkuersche/wochenplan-pwa-preview` kopierte. Das war die Testphase
vor der Integration. Seit V9.25.3 sind Seite, Workflow, der Prototyp `planning2.js`,
das Vorschlagsfenster (`planning2-targeted-suggestions.js`) und die Testdaten-Übergabe
entfernt. Die Regeltests laufen seitdem gegen `planning2-live.js`, also gegen die
echte App.

## Rechenkern der Vorschläge (entfernt)

Seit V9.25.4 ist auch der abgeschaltete Rechenkern der „Vorschläge auf Abruf“ entfernt:
Kandidaten- und Paketberechnung (`planning2-mutation-packages.js`), das Übernehmen von
Vorschlägen und die Entwickler-Ansicht „Alternativen“. Geblieben sind Besetzungsprüfung,
Tageshinweise, Wochen- und GFB-Summen sowie die automatischen Korrekturen beim Speichern
(08:55-Übertrag, 19:10-Abschluss). Abschnitte weiter unten, die Vorschläge beschreiben,
gelten nur noch als Rückblick.

## Aktueller Funktionsumfang

Die produktive App nutzt manuelle Schichteingaben und Besetzungshinweise.
V9.10 bietet „Vorschläge auf Abruf“. Die Oberfläche startet mit ausgeschalteten
Vorschlägen; nach dem Einschalten wird nur für eine ausdrücklich gewählte
Besetzungslücke gerechnet. Übernahme und Rücknahme sind im Browser geprüft.
Einzelheiten: [filial-alltag-v9.10.md](filial-alltag-v9.10.md).

Seit V9.19.4 ist der Schalter „Vorschläge auf Abruf“ aus der Oberfläche entfernt;
der Betreiber nutzt die Vorschläge nicht. Der Rechenkern liegt noch im Code und
wird in späteren Schritten herausgelöst. Besetzungshinweise sind davon nicht betroffen.

Aktuelle Fehler und Abnahmepunkte werden in
[stability-checklist.md](stability-checklist.md) geführt. MEP-Tabelle und ihre
Druck-/Exportgestaltung bleiben im aktuellen Auftrag unverändert.
