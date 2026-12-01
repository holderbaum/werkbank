# Werkbank

Die Werkbank ist ein strukturiertes Verzeichnis, in dem ein Mensch mit KI-Agenten arbeitet: eine `KONTEXT.md` als Schild an der Wand, dazu Regeln, Rollen und Workflows. Gedacht für Claude Cowork.

## Einrichten

Ordner in Cowork verbinden, neue Session starten, diesen Text hineinkopieren:

```
Hallo! Ich möchte in diesem Ordner meine Werkbank einrichten. Das ist eine
Arbeitsumgebung, in der wir beide gut zusammenarbeiten können.

Lade sie bitte herunter und folge der Anleitung, die dabei ist. Wenn du etwas
von mir brauchst, frag mich einfach.

---
Für den Agenten:
npx holderbaum-werkbank@latest
```

Englische Werkbank: `npx holderbaum-werkbank@latest --en`.

Der Agent legt das Gerüst an und bittet um Material: ein Gedächtnis-Export aus ChatGPT oder Claude, die Website, Unterlagen über das Unternehmen — alles per Drag & Drop in den Chat. Daraus entsteht die `KONTEXT.md`. Am Ende zeigt er zwei kurze Textblöcke, die du selbst in deine Claude-Einstellungen kopierst.

## Aktualisieren

In der Werkbank: „Werkbank updaten". Der Workflow `werkbank-update` sieht nach, ob es eine neue Version gibt, fragt einmal und spielt sie ein.

Werkbänke, die vor dem npm-Paket über die Bauanleitung eingerichtet wurden (v1.5 bis v4.0), haben diesen Workflow noch nicht. Einmal in den Chat der Werkbank:

> Aktualisiere meine Werkbank mit `npx holderbaum-werkbank@latest update` und folge der Anleitung, die der Befehl ausgibt.

> Update my workbench with `npx holderbaum-werkbank@latest update` and follow the instructions it prints.

Das Paket findet die Werkbank unter den verbundenen Ordnern selbst, sichert alles und bringt den Workflow `werkbank-update` mit.

## Zusatzrollen

Rollen, die nicht jede Werkbank braucht. Das Paket legt sie nur auf Befehl an, nie beim Einrichten; das Update hält sie aktuell, wo es sie gibt.

| Rolle | Befehl (deutsche Werkbank) | Befehl (englische Werkbank) | Was |
|---|---|---|---|
| Brückenbauer / Bridge Builder | `npx holderbaum-werkbank@latest rolle brueckenbauer` | `npx holderbaum-werkbank@latest role bridge-builder` | baut Anbindungen an Programme (Konnektoren als `.mcpb`-Erweiterung für Claude Desktop), in Cowork und Claude Code, unter Windows, macOS und Linux |

In den Chat der Werkbank:

> Richte in meiner Werkbank den Brückenbauer ein: `npx holderbaum-werkbank@latest rolle brueckenbauer` — und folge der Ausgabe des Befehls.

> Set up the Bridge Builder in my workbench: `npx holderbaum-werkbank@latest role bridge-builder` — and follow what the command prints.

Voraussetzung: Die Werkbank ist auf dem Stand des Pakets (sonst zuerst `update`). Der Befehl legt Rolle, Bauskript (`Werkbank/Konnektoren/bin/build-bundle.js`) und Konnektor-Vorlage an und gibt dem Agenten die Zeile für den Rollen-Index aus. Wer den Brückenbauer schon über holderbaum.io installiert hat (v1.0–v1.4), bekommt die neue Fassung mit `update`. Eine Datei mit der Zeile `<!-- eigene Fassung -->` in den ersten 8 Zeilen fasst das Paket nie an.

## Befehle

| Befehl | Was |
|---|---|
| `npx holderbaum-werkbank@latest` | einrichten (`--en` für Englisch) |
| `npx holderbaum-werkbank@latest update --pruefen` | anzeigen, was ein Update ändert |
| `npx holderbaum-werkbank@latest update` | aktualisieren |
| `npx holderbaum-werkbank@latest update --rueckgaengig` | letztes Update zurückdrehen |
| `npx holderbaum-werkbank@latest pruefen` | Werkzeug-Dateien prüfen |
| `npx holderbaum-werkbank@latest rolle <name>` | Zusatzrolle anlegen (englisch: `role <name>`; ohne Namen: Liste) |

Das Paket überschreibt nie Dateien des Nutzers. Ein Update ersetzt nur die Werkzeug-Dateien, die es selbst mitbringt, und sichert die alten Fassungen im Lauf-Ordner der Werkbank. Die Einrichtungsanleitung legt es außerhalb der Werkbank ab; nach der Einrichtung bleibt dort nichts davon liegen. Keine Abhängigkeiten.

Der Inhalt liegt offen in [`werkbank/de/`](werkbank/de/) und [`werkbank/en/`](werkbank/en/).

## Für den Agenten: wenn etwas schiefgeht

- **Welche Werkbank:** `update`, `pruefen` und `rolle` suchen die Werkbank unter den verbundenen Ordnern (`/sessions/<id>/mnt/<Ordner>`), wenn der aktuelle Ordner keine ist. Mehrere Treffer: den Nutzer fragen, dann `--dir <Pfad>`. Einrichten läuft im aktuellen Ordner: vorher mit `cd` in den verbundenen Ordner.
- **npm nicht erreichbar:** Dem Nutzer die Fehlermeldung zeigen. Nichts zusammenraten, keine Datei aus dem Gedächtnis schreiben.

## Entwicklung

- `npm test` — Einrichtung (de, en), Zusatzrollen, Update gegen jede Referenz-Werkbank, Bauskript (`test/bauen.js`; der Teil mit Netz baut die Konnektor-Vorlage über npm, auslassen mit `WERKBANK_OHNE_NETZ=1`), Prüfsummen-Liste aktuell.
- `test/referenz/` — Referenz-Werkbänke aller Versionen im Feld und ihre Quellen, siehe [`test/referenz/README.md`](test/referenz/README.md).
- `lib/bekannt.json`, `lib/zeilen.json` — Prüfsummen aller je ausgelieferten Werkzeug-Dateien und ihrer Zeilen; daran erkennt das Update die installierte Version und eigene Zeilen des Nutzers. Nach jeder Änderung an einer Werkzeug-Datei: `node tools/bekannt-erzeugen.js`.
- Release: neue Version in `package.json` auf `main` → GitHub Action prüft, ob es die Version auf npm schon gibt, testet, veröffentlicht per Trusted Publishing (Vorabfassung mit Bindestrich → `next`, sonst `latest`) und setzt den Tag `vX.Y.Z` (`.github/workflows/release.yml`).

Tests mit Agenten (Inhalt, Sperre, echter Lauf): [`test/agenten-tests.md`](test/agenten-tests.md).

Änderungen je Version: [CHANGELOG.md](CHANGELOG.md).

## Lizenz

- **Werkbank-Inhalt** (`werkbank/`: Werkbank-Regel, Sparringpartner, Workflow-Format, Workflows, SETUP, UPDATE): [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de). Nutzen, ändern, weitergeben, auch kommerziell, mit Namensnennung: „Holderbaum Werkbank von Jakob Holderbaum, https://github.com/holderbaum/werkbank“. Änderungen kennzeichnen. Details: [`werkbank/LICENSE.md`](werkbank/LICENSE.md).
- **Code** (`bin/`, `lib/`, `tools/`, `test/`): MIT, siehe [`LICENSE`](LICENSE).
- **Deine Werkbank gehört dir.** Was in deiner Werkbank entsteht (KONTEXT.md, eigene Regeln, Rollen, Workflows, Quellen), fällt nicht unter diese Lizenzen.
- **Der Name ist nicht lizenziert.** „Holderbaum“ und „Holderbaum Werkbank“ sind nicht Teil der Lizenz. Abgewandelte Fassungen bitte unter eigenem Namen anbieten.
