# Referenz-Werkbänke

Jede Version der Werkbank, die je über die Bauanleitung ausgeliefert wurde, als Werkbank, wie sie im Feld steht. Gegen diese Werkbänke prüft `test/update.js` bei jedem Lauf, dass das Update aus jeder Version funktioniert.

| Ordner | Inhalt |
|---|---|
| `quellen/<version>/<de\|en>/` | Bauanleitung und Werkzeug-Dateien, wie sie zum Release-Commit im Content-Repo standen |
| `quellen/changelog/` | Changelog-Einträge v1.5–v4.0 (der alte Update-Weg) |
| `werkbaenke/<de\|en>-<version>/` | erzeugte Referenz-Werkbank: frische Einrichtung mit der Testperson DuWaT plus Nutzerbestand (eigene Regel, Rolle, Workflow, Projekt) |
| `bauen.py`, `duwat.json` | Generator und Antworten der Testperson |

**Versionen im Feld:** DE v1.5, v2.0, v2.1, v2.2, v2.3, v3.0, v3.1, v3.2, v3.3, v3.4, v4.0, v5.0; EN v3.0–v5.0. v1.6 wurde nie veröffentlicht.

| Version | Release-Commit (Content-Repo) |
|---|---|
| v1.5 | `e07f54b8` (ältester erreichbarer Stand) |
| v2.0 | `2f155311` |
| v2.1 | `836b5678` |
| v2.2 | `75b7566a` |
| v2.3 | `04f4204d` |
| v3.0 | `0fcca171` |
| v3.1 | `dbfd58c5` |
| v3.2 | `7fd0a260` |
| v3.3 | `3eac877e` |
| v3.4 | `8bedaeae` |
| v4.0 | `5add4c97` |

**Befunde zur Erkennung:**
- v2.1 und v2.3 sind von ihrer Vorversion nicht zu unterscheiden — gleiche Werkzeug-Dateien, und ihre Bauanleitung schrieb die Vorversion in den Bootstrap-Block. Das Update meldet v2.0 bzw. v2.2; für den Zielzustand ist das gleich.
- EN v3.0 legte deutsche Pfade an (`KONTEXT.md`, `Werkbank/`). Das Update zieht sie auf `Workbench/` und `CONTEXT.md` um.
- v1.5 bis v2.3 haben `Werkbank/Aufgaben/` statt `Werkbank/Workflows/`.

**Regeln:** Referenz-Werkbänke nie von Hand ändern. Neu erzeugen: `werkbaenke/` entfernen, dann `python3 test/referenz/bauen.py` aus der Repo-Wurzel, danach `node tools/bekannt-erzeugen.js`. Für einen Test immer kopieren. Mit jedem Release kommt die gerade abgelöste Version als neue Referenz dazu — ab v5.0 aus dem Paket selbst (`npx holderbaum-werkbank@<version>` in einen leeren Ordner, KONTEXT.md aus der Vorlage mit `duwat.json`). Generator: `python3 test/referenz/bauen.py paket <version>` (braucht Netz) legt `de-v<Major.Minor>` und `en-v<Major.Minor>` an; Platzhalter der Paket-Vorlage aus `paket_platzhalter` in `duwat.json`. `de-v5.0`, `en-v5.0`: Paket 5.0.3 (abgelöst durch 5.1.0).

`quellen/paket-<version>/<de|en>/` hält Vorlage-Dateien einer abgelösten Paket-Fassung, die eine spätere Fassung geändert hat (vor der Änderung kopieren). `tools/bekannt-erzeugen.js` trägt sie unter ihrer Version ein, damit Werkbänke mit dieser Fassung als unverändert gelten.

## Brückenbauer (Zusatzrolle)

`quellen/brueckenbauer-v1.x/<version>[-<commit>]/<de|en>/` hält die Fassungen der Rolle, die vor 5.1 über holderbaum.io installiert wurden (Content-Repo `holderbaum-studios/holderbaum-content`, `werkstatt/rollen/brueckenbauer/` und `werkstatt/en/rollen/bridge-builder/`): `SYSTEM.md`, `bau-anleitung.md` bzw. `build-guide.md`, `install.txt` (Bauwerkzeuge als Heredocs), `manifest.txt`. Die Version im Ordnernamen ist die aus der Kopfzeile der `SYSTEM.md`; ein Commit-Suffix kennzeichnet einen weiteren Stand derselben Version. `tools/bekannt-erzeugen.js` trägt Rolle und Bauwerkzeuge unter ihrer Version ein.

| Ordner | Commit | Inhalt |
|---|---|---|
| `v1.0` | `14b992eb` | DE, letzter Stand vor v1.1 |
| `v1.0-5eee9de4` | `5eee9de4` | DE, Commit „Brückenbauer v1.1“ (Kopfzeile noch v1.0) |
| `v1.1` | `5add4c97` | DE und EN (EN erstmals), letzter Stand vor v1.2 |
| `v1.1-ee699f55` | `ee699f55` | DE, Zwischenstand v1.1 |
| `v1.2-2b826d04` | `2b826d04` | DE, erster Stand v1.2 |
| `v1.2` | `0700a125` (DE), `ffa6e5fd` (EN) | DE letzter Stand v1.2; EN v1.2 unverändert bis `ffa6e5fd` |
| `v1.3-2e47b9f3`, `v1.3` | `2e47b9f3`, `832d3690` | DE v1.3 (nur `manifest.txt` verschieden) |
| `v1.4` | `ffa6e5fd` | DE v1.4 |

`werkbaenke/de-v5.0-brueckenbauer-v1.4/` (Generator: `python3 test/referenz/bauen.py brueckenbauer`): Referenz de-v4.0 auf Paket 5.0.3 (Vorlage-Dateien aus `quellen/paket-5.0.3/de/`, `version.txt`) plus Brückenbauer v1.4 wie installiert, Index-Zeile v1, Register mit Nutzereintrag, Konnektor `werkbank-test` mit `node_modules`-Attrappe, `dist/`, `auslieferungen.log` und Deliverable. `.gitignore` nimmt `node_modules/` unter `werkbaenke/` ausdrücklich auf.

## Gewachsene Werkbank

`werkbaenke/de-gewachsen/` (Generator `gewachsen.py`) bildet eine über Monate gewachsene Werkbank nach — Bauplan von Holderbaum Studios, Inhalte erfunden: eigenes `regelsystem.md` statt `werkbank.md`, Sparringpartner mit wenigen eigenen Zeilen, FORMAT.md als „Aufgaben-Format" mit eigenen Abschnitten und Historie, KONTEXT.md über dem Richtwert mit eigener Gliederung, viele eigene Regeln, Rollen, Workflows (einer über dem Richtwert), `tools/`, `lib/`, eigene `.claude/CLAUDE.md`. Das Update muss sie im Modus ERGÄNZEN behandeln. Keine ausgelieferte Fassung — fließt nicht in `lib/bekannt.json` ein.
