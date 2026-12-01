# Konnektor: werkbank-<produkt>

## Use Cases

- [UC-1] <Wer> will <was>, damit <wozu>.

## Tools

| Tool | Use Case | Beschreibung | Lesen/Schreiben |
|------|----------|--------------|-----------------|
| `tool-name` | UC-1 | Was das Tool tut | Lesen |

## API-Referenz

- **Basis-URL:** https://api.example.com/v1
- **Auth:** Bearer Token | API Key | Session Cookie
- **Secret:** als `user_config`-Feld in `manifest.json` mit `"sensitive": true`. Claude Desktop speichert es verschlüsselt im Schlüsselbund des Betriebssystems; zur Laufzeit kommt es als env-Variable an (`src/config.ts`). Kein Klartext auf der Platte, kein Eintrag in eine JSON-Datei von Hand.
- **Rate Limit:** [Angabe]
- **Dokumentation:** [Link]

## Bauen und ausliefern

Aus dem Werkbank-Root, `<Zone>` = Zeitzone aus der `KONTEXT.md` der Werkbank:

```
node Werkbank/Konnektoren/bin/build-bundle.js werkbank-<produkt> --zone <Zone>         # Patch-Bump
node Werkbank/Konnektoren/bin/build-bundle.js werkbank-<produkt> minor --zone <Zone>   # neues Tool oder Feature
```

Das Bauskript baut in einer Temp-Kopie und erzwingt: 0 Runtime-Dependencies (Guard bricht ab, wenn `dependencies` nicht leer ist), sauberes Staging (`dist/`, `package.json`, `manifest.json`, kein `node_modules`), Smoke-Test des fertigen Bundles (`initialize` + `tools/list` mit mindestens einem Tool). Erst danach: Version in `manifest.json` und `package.json`, `Werkbank/Konnektoren/Deliverables/werkbank-<produkt>.mcpb`, Zeile in `auslieferungen.log`, Zeile im Register `Werkbank/Rollen/Brueckenbauer/anbindungen.md`. Ausgabe und Installation übernimmt der Brückenbauer. Anleitung: [[Werkbank/Rollen/Brueckenbauer/bau-anleitung.md]].

**Null Dependencies:** Der MCP-Server steckt in `src/mcp.ts` (eigener JSON-RPC-stdio-Core, kein `@modelcontextprotocol/sdk`). Konnektoren kommen mit Node-Builtins aus (`fetch` für HTTP, `node:crypto` usw.). Ausnahme (z. B. nativer DB-Treiber): `"allowRuntimeDeps": true` in `package.json` setzen UND hier begründen, sonst verweigert das Bauskript den Bau.

## Stand

- **Erstellt:** JJJJ-MM-TT
- **Letzte Änderung:** JJJJ-MM-TT
- **Status:** aktiv

## Checkliste

- [ ] Jedes Tool ist durch einen benannten Use Case begründet
- [ ] KONTEXT.md ist aktuell und vollständig
- [ ] `manifest.json`: alle Config-Felder mit verständlichen Beschreibungen, Secrets `"sensitive": true`
- [ ] Secret wird in `src/config.ts` aus env gelesen, Fehlerfall gibt verständliche Meldung
- [ ] Tool-Beschreibungen klar genug für Claude
- [ ] Dateien unter 200 Zeilen, TypeScript strict, kein `any`
- [ ] 0 Runtime-Dependencies (`dependencies` in `package.json` ist leer)
- [ ] Bauskript lief durch (inkl. Smoke-Test), Version wurde gebumpt
- [ ] Pfad und Version an den Brückenbauer gemeldet
