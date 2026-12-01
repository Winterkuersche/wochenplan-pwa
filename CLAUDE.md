# Wochenplan-PWA: Arbeitsregeln für Claude

Dienstplan-App einer Filiale. Sie läuft als PWA über GitHub Pages direkt aus
`main`: **jeder Merge nach `main` ist sofort die Live-Version.**

## Wer die App nutzt

- Zwei Personen: der Betreiber (iPhone, Safari / Home-Bildschirm-App) und seine
  Stellvertretung (Android, Chrome).
- Der Betreiber ist kein Entwickler. Änderungen in einfachen Worten erklären,
  ohne Fachbegriffe vorauszusetzen, und immer dazusagen, wie er sie in der App
  ausprobieren kann.
- Es gibt keine Vorschau-Umgebung für PRs. Geprüft wird über die automatischen
  Tests und danach in der Live-App. Änderungen deshalb klein halten.

## Ablauf für jede Änderung

1. Eigenen Branch anlegen (`claude/kurze-beschreibung`). Nie direkt auf `main`
   arbeiten; `main` ist geschützt.
2. Eine Idee pro Branch und Pull Request.
3. Vor dem Push lokal prüfen: `npm run check:all`.
4. Pull Request aufmachen. Fünf Prüfungen müssen grün sein, sonst ist der Merge
   gesperrt: `tests`, `browser (chromium)`, `browser (webkit)`,
   `check-sw-precache-assets`, `check-global-helper-collisions`.
5. Der Betreiber mergt selbst. Nicht selbst mergen, außer er bittet ausdrücklich
   darum.

In die PR-Beschreibung gehört: was sich für den Nutzer ändert, wie man es in der
App testet (Schritt für Schritt) und was bewusst nicht angefasst wurde.

## Befehle

- `npm test`: alle Unit-Tests (`tests/*.test.js`, Node-Testrunner).
- `npm run check:all`: Tests, Namenskollisionen und Service-Worker-Liste.
- `npm run test:browser`: Browserabläufe mit Playwright (laufen auch in GitHub
  Actions für Chromium und WebKit).
- `npm run sync:asset-version`: trägt `assetVersion` in die Script-Tags von
  `index.html` ein.

Die Datenbanktests brauchen `@electric-sql/pglite` (`npm ci`). Fehlt das Paket,
schlagen `collaboration-database` und `collaboration-proposal-items` fehl; das
ist dann kein Fehler im Code.

## Aufbau

- Kein Build-Schritt, kein Framework. `index.html` lädt klassische Scripts in
  fester Reihenfolge (kein `type="module"`); Funktionen sind global.
- Neue globale Hilfsfunktionen dürfen keinen vorhandenen Namen doppelt belegen
  (`npm run check:globals`).
- Neue Dateien, die die App lädt, müssen in `APP_FILES` in `sw.js` stehen, sonst
  fehlen sie offline (`npm run check:sw`).
- Texte von Nutzern (Namen, Gründe, Filialname) nie ungeprüft in `innerHTML`
  setzen: `textContent` verwenden oder mit der vorhandenen Escape-Funktion der
  Datei maskieren.

## Version bei App-Änderungen

Bei jeder Änderung, die in der App ankommt, in `version.js`:

- `version` erhöhen (sichtbare Versionsnummer),
- `assetVersion` erhöhen und `npm run sync:asset-version` ausführen,
- `cacheName` hochzählen, damit Handys den neuen Stand laden.

Einzelheiten: `docs/versioning.md`. Reine Doku-Änderungen brauchen das nicht.

## Daten und Sicherheit

- Auf den Geräten und in Supabase liegen echte Mitarbeiterdaten (Schichten,
  Urlaub, Krank). Keine echten Namen, E-Mail-Adressen, Sicherungsdateien oder
  Zugangsdaten ins Repository; es ist öffentlich.
- Nie mit Produktionsdaten oder dem echten Konto testen. Tests und Browserläufe
  nutzen ausgedachte Daten.
- Speicherschlüssel (`wochenplan_master_v10`, `wochenplan_plan_v10`, …) und das
  Sicherungsformat nicht umbenennen oder umbauen, ohne Übernahme alter Daten
  und Tests dafür.
- Änderungen in `supabase/*.sql` wirken erst, wenn der Betreiber sie im
  Supabase-Dashboard ausführt. Im PR deutlich darauf hinweisen und die Datei
  nennen. Tabellen bleiben privat; Zugriff nur über die geprüfte RPC-Funktion.
- Der Schlüssel in `cloud-config.js` ist absichtlich öffentlich. Andere
  Schlüssel (z. B. Service-Role) gehören nie in den Code.

## Nicht ohne ausdrücklichen Auftrag ändern

- MEP-Tabelle, Druckgeometrie und PDF-/Druckausgabe (siehe
  `CODE_REVIEW_TASKS.md`).
- Planung bleibt Montag bis Samstag.

## Doku

- Offene Punkte stehen nur in `docs/stability-checklist.md`; keine zweite Liste
  anlegen.
- Größere Funktionen bekommen eine kurze Notiz in `docs/`.
- Sprache in Oberfläche, Doku und PRs: Deutsch.
