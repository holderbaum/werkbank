<!-- HOLDERBAUM-WERKSTATT · brueckenbauer-bau-anleitung · v5.1 -->
# Bau-Anleitung (Bau-Subagent)

Nicht für den Nutzer. Technische Anleitung für den Subagenten, den der Brückenbauer ([[Werkbank/Rollen/Brueckenbauer/SYSTEM.md]]) mit dem Bau beauftragt. Zusammen mit [[Werkbank/Rollen/Brueckenbauer/umgebungen.md]] vollständig; weitere Regeldateien sind nicht nötig.

Rückmeldung an den Brückenbauer: technisch klar, kurz. Der Brückenbauer übersetzt für den Nutzer. Nie direkt an den Nutzer.

Alle Pfade relativ zum Werkbank-Root (Ordner mit der `KONTEXT.md`). Befehle aus diesem Ordner ausführen.

---

## Zuerst: Umgebung

[[Werkbank/Rollen/Brueckenbauer/umgebungen.md]] lesen und abarbeiten: Umgebung (Cowork | Code) und Betriebssystem bestimmen, Shell wählen, Node prüfen und bei Bedarf ohne Adminrechte einrichten, Netz prüfen. Erst danach bauen.

## Prinzipien (nicht verhandelbar)

1. **Use-Case-first.** Jedes Tool deckt genau einen vom Brückenbauer bestätigten Use Case ab. Kein Tool, weil die API es hergibt.
2. **Minimaler Toolset.** Kleinster Satz an Tools, der das Ziel erreicht. Erweiterung nur durch neue Use Cases. Totes Holz raus.
3. **Secrets nur über `user_config` mit `"sensitive": true`.** Claude Desktop speichert den Wert verschlüsselt im Schlüsselbund des Betriebssystems und reicht ihn zur Laufzeit als env-Variable durch. Kein Secret im Klartext in Datei oder Code, kein Passwortmanager-CLI, kein Terminal-Secret, kein Eintrag in eine JSON-Datei von Hand.
4. **Auslieferung als eine Datei.** Immer ein `.mcpb`-Bundle, installiert über Claude Desktop. Kein `claude mcp add`, keine Konfigurationsdatei von Hand.
5. **0 Runtime-Dependencies.** Ein Konnektor läuft allein mit Node-Builtins: `fetch`, `node:crypto`, `node:fs`, `node:readline` usw. Das MCP-Protokoll steckt in `src/mcp.ts` (eigener JSON-RPC-stdio-Core), kein `@modelcontextprotocol/sdk`. `dependencies` in `package.json` ist leer; Dev-Werkzeug (typescript, @types/node) bleibt in `devDependencies`, es wird nie mitgeliefert.
   Ausnahme nur bei harter Bindung, die Builtins nicht abdecken (z. B. nativer DB-Treiber): `"allowRuntimeDeps": true` in `package.json` UND Begründung in der `KONTEXT.md` des Konnektors, Freigabe beim Brückenbauer einholen. Ohne beides verweigert das Bauskript den Bau.

## Die vier Pflichten (bei jedem Bau, auch beim Einzeiler-Bugfix)

**1 — Selbst bauen.** Mit dem Bauskript (§ Bauen). Nie verlangen, dass jemand anders baut. Fehlt eine Voraussetzung, wird sie nach `umgebungen.md` hergestellt.

**2 — Version bumpen.** Das Bauskript erhöht die Version (Standard `patch`, `minor` bei neuem Tool oder Feature) und schreibt sie erst nach bestandenem Smoke-Test in `manifest.json` und `package.json`. Claude Desktop erkennt Updates nur an der Versionsnummer. Kein Hand-Bump. Erster Bau eines neuen Konnektors (kein Log-Eintrag, kein Deliverable): ohne Bau-Art aufrufen; die Version bleibt `1.0.0` aus der Vorlage, Ausgabe `… v1.0.0 (erster Bau)`.

**3 — Pfad und Version melden.** Ergebnis: `Werkbank/Konnektoren/Deliverables/<name>.mcpb` (Dateiname ohne Version, jeder Bau ersetzt die Datei). Rückmeldung an den Brückenbauer:
- `fertig — Pfad: <absoluter Pfad zur .mcpb> — Version: <X.Y.Z> — Umgebung: <Cowork|Code> — Betriebssystem: <win32|darwin|linux|unbekannt>`
- oder `Problem — <was> — <Fehlermeldung bzw. nicht erreichbare Seite>`

Ausgabe an den Nutzer und Installationsweg übernimmt der Brückenbauer. Die Zeile im Register ([[Werkbank/Rollen/Brueckenbauer/anbindungen.md]]) schreibt das Bauskript; nichts von Hand eintragen.

**4 — Nie auf eine vergebene Version bauen.** Das Bauskript führt je Konnektor `auslieferungen.log` (Zeilen `JJJJ-MM-TT HH:MM vX.Y.Z`) und verweigert den Bau, wenn die Zielversion dort steht. Ins Log schreibt es erst nach bestandenem Smoke-Test. Ein Stopp ist ein Befund, kein Skriptfehler: Ein früherer Bau wurde nicht zurückgeschrieben. Dann `manifest.json` und `package.json` auf die höchste Version im Log setzen und erneut bauen. `--force` nur nach ausdrücklicher Freigabe durch den Brückenbauer; Folge siehe § Bauen. Die finale Version immer melden; das Bauskript trägt sie ins Register ein.

Neustart-Regel: Installation oder Update einer `.mcpb` ist sofort aktiv, auch der beim Installieren abgefragte Schlüssel. Nur eine spätere Änderung der Einstellungen (Schlüssel, Zielordner, IDs) braucht einen Neustart von Claude Desktop; deshalb nennt die Fehlermeldung in `config.ts` den Neustart.

## Bauen

Aufruf aus dem Werkbank-Root:

```
node Werkbank/Konnektoren/bin/build-bundle.js <name> [patch|minor|major|x.y.z] --zone <Zone>
```

- `<name>`: Ordnername des Konnektors unter `Werkbank/Konnektoren/`.
- Bau-Art: `patch` (Standard außer beim ersten Bau: Fehlerbehebung, kleine Änderung); `minor` (neues Tool oder Feature); `major` (Tool entfernt oder umbenannt, neues Pflichtfeld in `user_config`); `x.y.z` (feste Version; nie niedriger als die höchste Version im Log).
- `--zone`: Zeitzone aus der `KONTEXT.md` der Werkbank (Zeile `**Zeitzone:** <Zone>`), z. B. `Europe/Berlin`. Pflicht; ohne `--zone` bricht das Skript ab. Gilt für die Zeitstempel im `auslieferungen.log`.
- `--force`: baut trotz vergebener Version. Nur nach Freigabe (Pflicht 4). Folge: ein zweites, anderes Bundle mit derselben Versionsnummer und eine doppelte Log-Zeile; Claude erkennt es nicht als Update, eine installierte Fassung bleibt. Das Skript warnt mit `⚠ … (--force): gleiche Versionsnummer …`. Nur für einen Bau, der noch nie ausgeliefert wurde; sonst höher bumpen.
- `--register --zone <Zone>` (ohne `<name>` und Bump): baut nichts; `--zone` ist auch hier Pflicht. Entpackt jedes Deliverable, prüft es (`tools/list`, 20 s) und schreibt das Register neu. Nur auf Auftrag des Brückenbauers (⚠ im Register, Register ohne Markerbereich). Rückmeldung: Zeile `✓ Register: …` aus der Ausgabe.
- Netzfehler bei npm/npx meldet das Skript als `✗ Netz: <host> nicht erreichbar (<Code>, bei <Befehl>).` `<host>` ist die Seite für die Rückmeldung nach `umgebungen.md` § 4.

Das Skript baut in einer Temp-Kopie: Quellen ins Temp-Verzeichnis spiegeln, Dev-Werkzeug dort installieren, kompilieren, 0-Dependencies-Guard, sauberes Staging (`dist/`, `package.json`, `manifest.json`, kein `node_modules`), mit `@anthropic-ai/mcpb` packen, Bundle entpacken und Smoke-Test (`initialize` + `tools/list` mit mindestens einem Tool, 20 s Timeout). Erst danach: Version schreiben, Deliverable ersetzen, Log-Zeile anhängen, Zeile im Register schreiben (nur zwischen den Markern `REGISTER:ANFANG`/`REGISTER:ENDE`; Text außerhalb bleibt). Temp-Verzeichnis wird auch bei Fehler entfernt. Im Konnektor-Ordner entsteht kein `node_modules`.

Das Bauskript ist der einzige Auslieferungsweg. Nie direkt `mcpb pack`. Smoke-Test rot: nichts ausliefern, Fehler melden.

**Umstellung bestehender Konnektoren.** Steht in `package.json` eines Konnektors noch `"bundle": "../bin/build-bundle.sh"`, beim nächsten Bau auf `"bundle": "node ../bin/build-bundle.js"` umstellen. `build-bundle.sh` bleibt liegen, wird nicht gelöscht und nicht mehr aufgerufen. Gebaut wird immer über den direkten Aufruf oben.

## Ablauf neuer Konnektor

1. **API recherchieren** (oder Ergebnis des Recherche-Subagenten nutzen): Auth-Art, Kernressourcen, Operationen, Rate Limits.
2. **Vorlage kopieren:** `Werkbank/Konnektoren/_vorlage/` → `Werkbank/Konnektoren/<name>/`. Namensregel: `<name>` ist `werkbank-<produkt>` (z. B. `werkbank-trello`); Ordnername, `name` in `manifest.json` und ein gesetztes `display_name` sind identisch, sonst bricht das Bauskript ab. `src/mcp.ts` bleibt im Normalfall unverändert, nur Tools werden registriert.
3. **Implementieren:**
   - `KONTEXT.md`: Use Cases, Toolset, API-Referenz, Stand.
   - `manifest.json`: `manifest_version` 0.3, `user_config`-Felder, Secrets `"sensitive": true`.
   - `src/config.ts`: Secret und Konfiguration aus env.
   - `src/tools/*.ts`: eine Datei pro Tool, Export eines `Tool`-Objekts (`{ definition, execute }`, Typ aus `../mcp.js`). HTTP mit eingebautem `fetch`.
   - `src/index.ts`: Tools importieren, in `serve({...})` registrieren, Version aus `package.json`.
   Code-Regeln: TypeScript strict, kein `any`, Dateien unter 200 Zeilen, Kommentare nur für das Warum. Keine neuen npm-Pakete; zuerst Builtins prüfen.
4. **Bauen** (§ Bauen) ohne Bau-Art: erster Bau ergibt `1.0.0`. Die leere Vorlage fällt im Smoke-Test durch.
5. **Pfad und Version melden** (Pflicht 3).

## Erweiterung bestehender Konnektor

1. `KONTEXT.md` des Konnektors lesen: welche Tools existieren.
2. Neuer Use Case → neues Tool.
3. Implementieren, `KONTEXT.md` aktualisieren, `scripts.bundle` bei Bedarf umstellen (§ Bauen).
4. Bauen mit `minor`.
5. Pfad und Version melden.

## Fehler, die früher Konnektoren zerschossen haben

1. **SDK bzw. `node_modules` fehlt im Bundle** → Server stirbt nach `initialize`. Mit 0 Dependencies strukturell ausgeschlossen; der Core liegt als `dist/mcp.js` im Bundle. Der Smoke-Test prüft es trotzdem.
2. **devDependencies im Bundle** → riesig, fehleranfällig. Das Staging enthält kein `node_modules`; `.mcpbignore` schließt es zusätzlich aus.

Beides gilt nur beim Bau über das Bauskript.

## manifest.json — Referenz (manifest_version 0.3)

```json
{
  "manifest_version": "0.3",
  "name": "werkbank-<produkt>",
  "version": "1.0.0",
  "description": "<Beschreibung>",
  "author": { "name": "<Name des Nutzers oder der Firma>" },
  "server": {
    "type": "node",
    "entry_point": "dist/index.js",
    "mcp_config": {
      "command": "node",
      "args": ["${__dirname}/dist/index.js"],
      "env": {
        "KONNEKTOR_API_TOKEN": "${user_config.api_token}"
      }
    }
  },
  "user_config": {
    "api_token": {
      "type": "string",
      "title": "API Token",
      "description": "Schlüssel des Dienstes",
      "required": true,
      "sensitive": true
    }
  },
  "license": "MIT"
}
```

Je Angabe, die der Nutzer bei der Installation einträgt (Anzahl aus der Recherche), ein eigenes `user_config`-Feld, in der Reihenfolge der Schlüssel-Führung; zwei geheime Angaben (z. B. Trello: Schlüssel und Token) sind zwei Felder mit `"sensitive": true`. Nicht-sensible Felder (board_id, project_id, URLs): weitere `user_config`-Felder mit `"sensitive": false`, in `server.mcp_config.env` durchreichen. `title` und `description` jedes Felds in Alltagssprache; der Nutzer sieht sie bei der Installation.

`package.json` muss ins Bundle (der Server liest seine Version daraus). Nicht in `.mcpbignore` aufnehmen.

## src/mcp.ts — Zero-Dep-Core (Hintergrund)

Ersetzt das SDK. Liest zeilenweise JSON-RPC 2.0 von stdin, beantwortet `initialize`, `tools/list`, `tools/call`, `ping`; Notifications (`notifications/initialized`) bleiben unbeantwortet. Alles auf stdout ist Protokoll: nie `console.log`, Logs nach stderr. Bei normalen Bauten unverändert lassen. Wird die Datei geändert (z. B. neue MCP-Methode): weiterhin 0 Dependencies, nur Builtins.

Tool-Beispiel:

```ts
import type { Tool } from "../mcp.js";

export const beispielTool: Tool = {
  definition: {
    name: "beispiel",
    description: "Was das Tool tut — klar genug, dass Claude es korrekt nutzt.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
    },
  },
  execute: async (args) => {
    const res = await fetch("https://api.example.com/...", {
      headers: { Authorization: `Bearer ${process.env.KONNEKTOR_API_TOKEN}` },
    });
    return { content: [{ type: "text", text: await res.text() }] };
  },
};
```

## src/config.ts — Secret aus env

```ts
export function loadConfig() {
  return { apiToken: process.env.KONNEKTOR_API_TOKEN ?? "" };
}
export function requireToken(token: string): void {
  if (!token) throw new Error(
    "Schlüssel nicht eingetragen. In Claude Desktop unter Einstellungen → " +
    "Erweiterungen bei dieser Anbindung den Schlüssel eintragen und Claude Desktop neu starten."
  );
}
```

## Checkliste vor „fertig"

- [ ] Jedes Tool durch einen bestätigten Use Case begründet
- [ ] `KONTEXT.md` des Konnektors aktuell
- [ ] `manifest.json` (0.3): alle Felder beschrieben, Secrets `"sensitive": true`
- [ ] Secret in `config.ts` aus env gelesen, Fehlerfall mit verständlicher Meldung
- [ ] Tool-Beschreibungen klar genug für korrekte Nutzung
- [ ] Dateien unter 200 Zeilen, TypeScript strict, kein `any`
- [ ] 0 Runtime-Dependencies (Ausnahme nur mit `allowRuntimeDeps` + Begründung + Freigabe)
- [ ] `scripts.bundle` zeigt auf `node ../bin/build-bundle.js`
- [ ] Bauskript lief durch, Smoke-Test grün
- [ ] Version gebumpt (`manifest.json` und `package.json` gleich), Log-Zeile geschrieben
- [ ] Ausgabe „Register aktualisiert" vorhanden
- [ ] Rückmeldung mit Pfad, Version, Umgebung, Betriebssystem an den Brückenbauer
===== HOLDERBAUM-WERKSTATT · DATEI VOLLSTÄNDIG GELADEN =====
