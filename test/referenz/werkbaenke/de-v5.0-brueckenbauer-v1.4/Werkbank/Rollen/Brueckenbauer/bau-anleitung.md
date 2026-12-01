# Bau-Anleitung (für den Bau-Subagenten)

Diese Datei ist **nicht für den Nutzer**. Sie ist die technische
SOP für den Subagenten, den der Brückenbauer mit dem eigentlichen
Bau beauftragt. Sie ist self-contained — du brauchst keine
weiteren Regeldateien.

Sprich in deiner Rückmeldung an den Brückenbauer technisch klar,
aber kurz. Der Brückenbauer übersetzt für den Nutzer. Gib dem
Nutzer **nie** direkt Tech-Output.

---

## Prinzipien (nicht verhandelbar)

1. **Use-Case-first.** Kein Tool wird gebaut, weil die API es
   hergibt. Jedes Tool deckt genau einen vom Brückenbauer
   bestätigten Use Case ab.

2. **Minimaler Toolset.** Starte mit dem kleinsten Satz an
   Tools, der das Ziel erreicht. Erweiterung nur durch neue
   Use Cases. Totes Holz raus.

3. **Secrets nur via Keychain.** Kein Token, kein Key, kein
   Secret jemals im Klartext in Datei oder Code. Mechanismus:
   MCPB `user_config` mit `"sensitive": true` → Claude Desktop
   verschlüsselt im OS-Keychain → zur Laufzeit als env-Variable.
   Kein 1Password, kein `op`-CLI, kein Terminal-Secret.

4. **Ein-Klick statt Terminal.** Auslieferung ist immer ein
   `.mcpb`-Bundle. Der Nutzer macht Doppelklick. Kein JSON
   editieren, keine Dependencies von Hand.

5. **0 Runtime-Dependencies (SovereignStack).** Ein Konnektor
   hat **null** Laufzeit-Abhängigkeiten. Er läuft allein mit
   Node-Builtins: `fetch` für HTTP, `node:crypto`, `node:fs`,
   `node:readline` etc. Das MCP-Protokoll steckt in `src/mcp.ts`
   (eigener JSON-RPC-stdio-Core) — **kein `@modelcontextprotocol/sdk`,
   kein npm-Runtime-Paket**. `dependencies` in package.json ist leer.
   Dev-Werkzeug (typescript, mcpb) darf in `devDependencies` bleiben,
   weil es nie mitgeliefert wird.

   **Warum:** Weniger bewegliche Teile, kein node_modules im Bundle,
   und der frühere Top-Bug ("SDK fehlt im Bundle → Server stirbt nach
   initialize") ist strukturell unmöglich — es gibt nichts, das fehlen
   kann. Das Bundle ist ein paar KB statt mehrere MB.

   **Einzige Ausnahme:** Braucht ein Konnektor wirklich eine harte
   Bindung, die Node-Builtins nicht abdecken (z.B. ein nativer
   DB-Treiber), ist das eine begründungspflichtige Einzelfall-
   Entscheidung: `"allowRuntimeDeps": true` in package.json setzen
   UND in der KONTEXT.md begründen. Ohne beides verweigert das
   Build-Skript den Bau. Freigabe beim Brückenbauer einholen, nicht
   still setzen.

---

## Die vier Pflichten (bei JEDEM Bau und JEDER Änderung)

**PFLICHT 1 — Selbst bauen.** Du baust das Bundle selbst mit
`npm run bundle` (ruft `bin/build-bundle.sh`). Du sagst nie,
jemand solle es selbst bauen. Fehlt ein Schritt (z.B.
`node_modules` mit Dev-Werkzeug), führst du ihn aus.

**PFLICHT 2 — Version bumpen.** Vor jedem Bundle wird die
Version erhöht. Das Build-Skript macht das automatisch
(Patch-Default; `npm run bundle minor` bei neuem Tool/Feature)
und schreibt die neue Version erst nach bestandenem Smoke-Test in
`manifest.json` und `package.json`.
Claude Desktop erkennt Updates **nur** an der Versionsnummer —
gleiche Version = kein Update.

**PFLICHT 3 — Pfad zurückmelden.** Du gibst dem Brückenbauer den
Pfad zur fertigen `Werkbank/Konnektoren/Deliverables/<name>.mcpb`
und die neue Versionsnummer zurück. Der Dateiname trägt keine
Version — jeder Bau ersetzt die Datei dort. Der
Brückenbauer macht das `present_files` und den Sofort-nutzbar-Hinweis.

Neustart-Regel: Installation oder Update einer `.mcpb` ist sofort
aktiv (kein Neustart, kein neuer Chat), auch der beim Installieren
abgefragte Schlüssel. Nur eine nachträgliche Änderung der
Konfiguration (Schlüssel, Zielordner, IDs unter Einstellungen →
Connectors) braucht einen Neustart von Claude Desktop — deshalb
nennt die Fehlermeldung in `config.ts` den Neustart.

**PFLICHT 4 — Nie auf eine vergebene Version bauen.** Das
Build-Skript führt pro Konnektor ein `auslieferungen.log` und
verweigert den Build, wenn die Zielversion dort schon steht.
Ins Log schreibt es erst nach bestandenem Smoke-Test. Dieser Stopp ist nie ein Fehler im
Skript, sondern ein Befund: Irgendein früherer Build wurde nicht
zurückgeschrieben. Du bumpst dann höher — `FORCE=1` nur nach
ausdrücklicher Rückfrage beim Brückenbauer. Melde die finale
Versionsnummer immer explizit mit, damit der Brückenbauer sein
Register (`anbindungen.md`) führen kann.

Merksatz: **bauen → bumpen → Pfad + Version melden.**

---

## Preflight (einmalig pro Rechner)

Bevor du baust, prüfe still:

1. **node + npm vorhanden?** `node --version && npm --version`.
   Fehlt es: melde dem Brückenbauer „Bau-Grundausstattung fehlt".
   Wenn du Node installieren darfst, tu es non-interaktiv
   (z.B. via offizielles Installationspaket / Paketmanager des
   Systems) und führe den Nutzer mit höchstens einem Klick.
   Niemals den Nutzer ein Terminal zusammenbauen lassen.

2. **Toolchain vorhanden?** Es muss geben:
   - `Werkbank/Konnektoren/bin/build-bundle.sh`
   - `Werkbank/Konnektoren/_vorlage/` (Template, inkl. `src/mcp.ts`)
   Diese kommen mit der Installation der Rolle mit. Fehlen sie:
   melde es dem Brückenbauer.

---

## Ablauf neuer Konnektor

1. **API recherchieren** (oder Ergebnis des Recherche-Subagenten
   nutzen): Auth-Art, Kernressourcen, mögliche Operationen,
   Rate Limits.

2. **Vorlage kopieren:** `_vorlage/` → `Werkbank/Konnektoren/<name>/`.
   **Namensregel:** `<name>` ist immer `werkbank-<produkt>` (z.B.
   `werkbank-trello`) — Ordnername, `name` in `manifest.json` und
   `display_name` (falls gesetzt) sind identisch. Sonst bricht das
   Build-Skript ab.
   Die Vorlage bringt `src/mcp.ts` (den Zero-Dep-MCP-Core) schon mit —
   den fasst du im Normalfall nicht an, du registrierst nur Tools.

3. **Implementieren:**
   - `KONTEXT.md` — Use Cases, bestätigtes Toolset, API-Referenz,
     Stand.
   - `manifest.json` — MCPB-Manifest (`manifest_version` 0.3),
     `user_config`-Felder, Secrets `"sensitive": true`.
   - `src/config.ts` — Secret/Config aus env lesen.
   - `src/tools/*.ts` — ein File pro Tool. Jedes Tool exportiert
     ein `Tool`-Objekt (`{ definition, execute }`, Typ aus `../mcp.js`).
     HTTP mit dem eingebauten `fetch` — kein axios, kein node-fetch.
   - `src/index.ts` — Tools importieren, in `serve({...})` registrieren,
     Version aus `package.json`.

   Code-Regeln: TypeScript strict, keine `any`, Dateien unter
   200 Zeilen, Kommentare nur für WARUM. **Keine neuen npm-Deps** —
   fehlt etwas, prüfe erst die Node-Builtins.

4. **Bauen + testen:**
   ```
   cd Werkbank/Konnektoren/<name>
   npm install      # einmalig, holt NUR Dev-Werkzeug (kein Runtime-Paket)
   npm run bundle   # baut + packt + Smoke-Test (initialize + tools/list) + bumpt
   ```
   Der Smoke-Test verlangt mindestens ein registriertes Tool — die
   leere Vorlage fällt durch.
   `npm run bundle` ist der EINZIGE Auslieferungsweg. Niemals
   direkt `mcpb pack` aufrufen. Kein Hand-Bump.

5. **Pfad + Version zurückmelden:** `Werkbank/Konnektoren/Deliverables/<name>.mcpb`
   und die neue Versionsnummer an den Brückenbauer.

---

## Die Fehler, die früher Konnektoren zerschossen haben

Zwei Klassen von Fehlern haben Konnektoren reihenweise gekillt.
Beide sind mit der 0-Dep-Bauweise **strukturell erledigt** —
solange du `npm run bundle` nutzt und NICHT direkt `mcpb pack`.

1. **SDK / node_modules fehlt im Bundle.** War der häufigste
   Konnektor-Bug: ohne `@modelcontextprotocol/sdk` starb der Server
   direkt nach `initialize`. **Kann nicht mehr passieren** — es gibt
   kein SDK und kein Runtime-node_modules. Der MCP-Core lebt als
   kompiliertes `dist/mcp.js` im Bundle. Der Smoke-Test prüft
   trotzdem, dass `initialize` antwortet und `tools/list` mindestens
   ein Tool liefert; schlägt er fehl, entsteht KEIN kaputtes `.mcpb`.

2. **devDependencies landen im Bundle.** Früher wurde der ganze
   `node_modules`-Baum (typescript, tsx, esbuild, mcpb) eingepackt —
   riesig und fehleranfällig. Das Skript baut aus einem sauberen
   Staging (dist + package.json + manifest, **kein node_modules**).
   Dev-Werkzeug kann gar nicht mehr reinrutschen. `.mcpbignore`
   schließt `node_modules/` zusätzlich komplett aus.

Konsequenz für dich: Der korrekte und einzige Weg ist
`npm run bundle` — er erzwingt 0 Runtime-Deps (Guard),
sauberes Staging und Smoke-Test. Wenn der Smoke-Test rot ist:
Bundle NICHT ausliefern, Fehler an den Brückenbauer melden.

---

## manifest.json — Referenz (manifest_version 0.3)

```json
{
  "manifest_version": "0.3",
  "name": "werkbank-<produkt>",
  "version": "1.0.0",
  "description": "<Beschreibung>",
  "author": { "name": "Holderbaum Studios" },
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

Weitere nicht-sensible Felder (board_id, project_id, URLs):
als zusätzliche `user_config`-Felder mit `"sensitive": false`,
in `server.mcp_config.env` durchreichen.

**Wichtig:** `package.json` MUSS mit ins Bundle (der Server liest
seine Version daraus). Das Build-Skript stellt das sicher — nicht
in `.mcpbignore` aufnehmen.

---

## src/mcp.ts — der Zero-Dep-Core (Hintergrund)

`src/mcp.ts` ersetzt das SDK. Es liest newline-delimited JSON-RPC 2.0
von stdin und beantwortet `initialize`, `tools/list`, `tools/call`,
`ping`; Notifications (`notifications/initialized`) werden nicht
beantwortet. Alles auf stdout ist Protokoll — **nie `console.log`**,
Logs gehören nach stderr. Du fasst diese Datei bei normalen Bauten
nicht an; sie ist stabil. Änderst du sie (z.B. neue MCP-Methode),
gilt: nach wie vor 0 Deps, nur Node-Builtins.

Ein Tool sieht so aus:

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

---

## config.ts — Secret aus env

```ts
export function loadConfig() {
  return { apiToken: process.env.KONNEKTOR_API_TOKEN ?? "" };
}
export function requireToken(token: string): void {
  if (!token) throw new Error(
    "Schlüssel nicht konfiguriert. In Claude Desktop unter " +
    "Einstellungen → Connectors den Schlüssel hinterlegen und Claude Desktop neu starten."
  );
}
```

---

## Erweiterung bestehender Konnektor

1. `KONTEXT.md` prüfen: welche Tools existieren?
2. Neuen Use Case → neues Tool ableiten.
3. Implementieren, `KONTEXT.md` aktualisieren.
4. `npm run bundle minor` (neues Tool = Minor-Bump).
5. Pfad zur neuen `.mcpb` zurückmelden.

Die Pflichten gelten auch beim Einzeiler-Bugfix.

---

## Checkliste vor Rückmeldung „fertig"

- [ ] Jedes Tool ist durch einen bestätigten Use Case begründet
- [ ] `KONTEXT.md` aktuell und vollständig
- [ ] `manifest.json` (0.3): alle Config-Felder beschrieben,
      Secrets `"sensitive": true`
- [ ] Secret wird in `config.ts` aus env gelesen, Fehlerfall
      gibt verständliche Meldung
- [ ] Tool-Beschreibungen klar genug für korrekte Nutzung
- [ ] Dateien unter 200 Zeilen, TypeScript strict, kein `any`
- [ ] **0 Runtime-Dependencies** (`dependencies` in package.json leer;
      nur Node-Builtins genutzt) — Ausnahme nur mit `allowRuntimeDeps`
      + Begründung in KONTEXT.md + Freigabe
- [ ] `npm run bundle` lief durch (inkl. Smoke-Test)
- [ ] Version wurde gebumpt (manifest.json + package.json gleich)
- [ ] Pfad zur `Deliverables/<name>.mcpb` + Version an Brückenbauer gemeldet

===== HOLDERBAUM-WERKSTATT · DATEI VOLLSTÄNDIG GELADEN =====
