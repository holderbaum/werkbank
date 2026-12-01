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

---

## Die vier Pflichten (bei JEDEM Bau und JEDER Änderung)

**PFLICHT 1 — Selbst bauen.** Du baust das Bundle selbst mit
`npm run bundle` (ruft `bin/build-bundle.sh`). Du sagst nie,
jemand solle es selbst bauen. Fehlt ein Schritt (z.B.
`node_modules`), führst du ihn aus.

**PFLICHT 2 — Version bumpen.** Vor jedem Bundle wird die
Version erhöht. Das Build-Skript macht das automatisch
(Patch-Default; `npm run bundle minor` bei neuem Tool/Feature).
Claude Desktop erkennt Updates **nur** an der Versionsnummer —
gleiche Version = kein Update.

**PFLICHT 3 — Pfad zurückmelden.** Du gibst dem Brückenbauer den
Pfad zur fertigen `<name>-v<version>.mcpb` zurück. Der
Brückenbauer macht das `present_files` und den Neustart-Hinweis.

**PFLICHT 4 — Nie auf eine vergebene Version bauen.** Das
Build-Skript führt pro Konnektor ein `auslieferungen.log` und
verweigert den Build, wenn die Zielversion dort oder als
`-v*.mcpb` schon existiert. Dieser Stopp ist nie ein Fehler im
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
   - `Werkbank/Konnektoren/_vorlage/` (Template)
   Diese kommen mit der Installation der Rolle mit. Fehlen sie:
   melde es dem Brückenbauer.

---

## Ablauf neuer Konnektor

1. **API recherchieren** (oder Ergebnis des Recherche-Subagenten
   nutzen): Auth-Art, Kernressourcen, mögliche Operationen,
   Rate Limits.

2. **Vorlage kopieren:** `_vorlage/` → `Werkbank/Konnektoren/<name>/`.

3. **Implementieren:**
   - `KONTEXT.md` — Use Cases, bestätigtes Toolset, API-Referenz,
     Stand.
   - `manifest.json` — MCPB-Manifest (`manifest_version` 0.3),
     `user_config`-Felder, Secrets `"sensitive": true`.
   - `src/config.ts` — Secret/Config aus env lesen.
   - `src/tools/*.ts` — ein File pro Tool.
   - `src/index.ts` — Server-Setup, Tool-Registrierung, Version
     aus `package.json`.

   Code-Regeln: TypeScript strict, keine `any`, Dateien unter
   200 Zeilen, Kommentare nur für WARUM.

4. **Bauen + testen:**
   ```
   cd Werkbank/Konnektoren/<name>
   npm install      # einmalig, falls node_modules fehlt
   npm run bundle   # baut + bumpt + packt + Smoke-Test (initialize)
   ```
   `npm run bundle` ist der EINZIGE Auslieferungsweg. Niemals
   direkt `mcpb pack` aufrufen — siehe § Die zwei Klassiker.
   Kein Hand-Bump.

5. **Pfad zurückmelden:** `Werkbank/Konnektoren/<name>/<name>-v<version>.mcpb`
   an den Brückenbauer.

---

## Die zwei Klassiker (so gehen sie NICHT mehr schief)

Zwei Fehler haben Konnektoren früher reihenweise zerschossen.
Beide sind im Build-Skript strukturell gelöst — aber nur, wenn
du `npm run bundle` nutzt und NICHT direkt `mcpb pack`.

1. **node_modules / SDK fehlt im Bundle.** Ohne
   `@modelcontextprotocol/sdk` stirbt der Server direkt nach
   `initialize` — der häufigste Konnektor-Bug. `npm run bundle`
   baut aus einem Staging-Verzeichnis und installiert dort die
   Prod-Deps frisch, sodass das SDK garantiert mit ins Bundle
   kommt. Der Smoke-Test prüft danach explizit, ob
   `node_modules/@modelcontextprotocol` da ist und `initialize`
   antwortet. Schlägt das fehl, entsteht KEIN kaputtes `.mcpb`.

2. **devDependencies landen im Bundle.** Früher wurde der ganze
   `node_modules`-Baum (inkl. typescript, tsx, esbuild, mcpb)
   eingepackt — riesig und fehleranfällig. Das Skript schreibt
   im Staging eine minimale `package.json` mit NUR
   `dependencies` (keine `devDependencies`) und installiert nur
   die. Dev-Werkzeug kann gar nicht mehr reinrutschen.

Konsequenz für dich: **Verlass dich nie auf die `.mcpbignore`-
Denylist** (sie ist nur Fallback). Der korrekte und einzige
Weg ist `npm run bundle` — er löst beide Klassiker per
Allowlist-Staging + Smoke-Test. Wenn der Smoke-Test rot ist:
Bundle NICHT ausliefern, Fehler an den Brückenbauer melden.

---

## manifest.json — Referenz (manifest_version 0.3)

```json
{
  "manifest_version": "0.3",
  "name": "werkbank-<name>",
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

## config.ts — Secret aus env

```ts
export function loadConfig() {
  return { apiToken: process.env.KONNEKTOR_API_TOKEN ?? "" };
}
export function requireToken(token: string): void {
  if (!token) throw new Error(
    "Schlüssel nicht konfiguriert. In Claude Desktop unter " +
    "Einstellungen → Connectors hinterlegen und neu starten."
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

Die drei Pflichten gelten auch beim Einzeiler-Bugfix.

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
- [ ] `npm run bundle` lief durch (inkl. Smoke-Test)
- [ ] Version wurde gebumpt (manifest.json + package.json gleich)
- [ ] Pfad zur `<name>-v<version>.mcpb` an Brückenbauer gemeldet
