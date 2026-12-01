# Konnektor: [Name]

## Use Cases

- [UC-1] Als User will ich..., damit...

## Tools

| Tool | Use Case | Beschreibung | Lesen/Schreiben |
|------|----------|--------------|-----------------|
| `tool-name` | UC-1 | Was das Tool tut | Lesen |

## API-Referenz

- **Basis-URL:** https://api.example.com/v1
- **Auth:** Bearer Token | API Key | Session Cookie
- **Secret:** Wird als `user_config`-Feld in manifest.json deklariert (`"sensitive": true`) und von Claude Desktop im OS-Keychain verschluesselt. Zur Laufzeit kommt es als env-Variable an (siehe `src/config.ts`). KEIN 1Password, KEIN Klartext auf der Platte.
- **Rate Limit:** [Angabe]
- **Dokumentation:** [Link]

## Bauen & Ausliefern

```
npm install              # einmalig, nur Dev-Werkzeug (kein Runtime-Paket)
npm run bundle           # baut + bumpt Version + packt .mcpb (Patch-Bump)
npm run bundle minor     # Minor-Bump bei neuem Tool/Feature
```

`npm run bundle` ruft `../bin/build-bundle.sh` auf. Das Skript erzwingt:
**0 Runtime-Dependencies** (Guard bricht ab, wenn `dependencies` nicht leer ist),
Version-Bump in manifest.json + package.json, sauberes Staging (dist +
package.json + manifest, kein node_modules) und einen Smoke-Test des fertigen
Bundles (`initialize` muss antworten). Danach `<name>-v<version>.mcpb` per
`present_files` an Jakob ausgeben (klickbar).

**Null Dependencies:** Der MCP-Server steckt in `src/mcp.ts` (eigener
JSON-RPC-stdio-Core, kein `@modelcontextprotocol/sdk`). Neue Konnektoren
kommen mit Node-Builtins aus (`fetch` für HTTP, `node:crypto` etc.). Echte
Ausnahme (z.B. harter DB-Treiber): `"allowRuntimeDeps": true` in package.json
setzen UND hier begründen — sonst verweigert das Build-Skript den Bau.

## Stand

- **Erstellt:** YYYY-MM-DD
- **Letzte Aenderung:** YYYY-MM-DD
- **Status:** aktiv

## Checkliste

- [ ] Jedes Tool ist durch einen benannten Use Case begruendet
- [ ] KONTEXT.md ist aktuell und vollstaendig
- [ ] manifest.json: alle Config-Felder mit korrekten Beschreibungen, Secrets als `"sensitive": true`
- [ ] Secret wird in `src/config.ts` aus env gelesen, Fehlerfall "Token nicht konfiguriert" gibt verstaendliche Meldung
- [ ] Tool-Beschreibungen klar genug fuer Claude
- [ ] Dateien unter 200 Zeilen
- [ ] TypeScript strict, keine Any-Types
- [ ] 0 Runtime-Dependencies (`dependencies` in package.json ist leer)
- [ ] `npm run bundle` laeuft durch (inkl. Smoke-Test) und Version wurde gebumpt
- [ ] `.mcpb` per `present_files` klickbar ausgegeben
