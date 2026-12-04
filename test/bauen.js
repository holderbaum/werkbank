'use strict';
// Bauskript der Zusatzrolle (werkbank/<sprache>/zusatz/…/bin/build-bundle.js).
// Offline: Argumente, Versions-Schutz, Zeitstempel, Smoke-Test-Auswertung und -Frist, kompletter Bau eines
// JavaScript-Konnektors mit einem Ersatz für mcpb (Testhaken BUILD_BUNDLE_MCPB), Aufräumen bei Fehlern.
// Register: Zeile nach dem Bau nur zwischen den Markern, Bestand außerhalb bleibt, v1-Register ohne Marker,
// englische Marker, ohne Rollen-Ordner nichts angelegt, `--register` (Deliverables neu einlesen, ⚠ bei Abweichung).
// Online (braucht registry.npmjs.org): Bau der _vorlage mit einem Test-Tool über das echte
// `npx @anthropic-ai/mcpb@2.1.2 pack/unpack`, danach `--register`. Auslassen mit WERKBANK_OHNE_NETZ=1.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const INHALT = path.join(__dirname, '..', 'werkbank');
const SKRIPT_DE = path.join(INHALT, 'de/zusatz/brueckenbauer/Werkbank/Konnektoren/bin/build-bundle.js');
const SKRIPT_EN = path.join(INHALT, 'en/zusatz/bridge-builder/Workbench/Connectors/bin/build-bundle.js');
const VORLAGE_DE = path.join(INHALT, 'de/zusatz/brueckenbauer/Werkbank/Konnektoren/_vorlage');
const REGISTER_DE = path.join(INHALT, 'de/zusatz/brueckenbauer/Werkbank/Rollen/Brueckenbauer/anbindungen.md');
const REGISTER_EN = path.join(INHALT, 'en/zusatz/bridge-builder/Workbench/Roles/BridgeBuilder/connections.md');
const bb = require(SKRIPT_DE);
const lies = (p) => fs.readFileSync(p, 'utf8');
// Zeilenende einer Datei (im Windows-Checkout CRLF) und ob alle Zeilen es haben.
const zeilenende = (t) => (/\r?\n/.exec(t) || ['\n'])[0];
const einheitlich = (t, nl) => (nl === '\r\n' ? !/(^|[^\r])\n/.test(t) : !t.includes('\r'));
const crlf = (t) => t.replace(/\r?\n/g, '\r\n');
const wirft = (f, re) => assert.throws(f, (e) => e instanceof bb.Abbruch && re.test(e.message));

// ---------------------------------------------------------------- Einheiten

assert.strictEqual(lies(SKRIPT_DE), lies(SKRIPT_EN), 'Bauskript DE ≠ EN');
// Argumente
wirft(() => bb.argumente(['werkbank-x']), /--zone/);
wirft(() => bb.argumente(['werkbank-x', '--zone', 'Mars/Olympus']), /Zeitzone: Mars\/Olympus/);
wirft(() => bb.argumente(['werkbank-x', 'riesig', '--zone', 'Europe/Berlin']), /Bump: riesig/);
assert.deepStrictEqual((({ name, bump, zone, force }) => ({ name, bump, zone, force }))(bb.argumente(['werkbank-x', 'minor', '--zone', 'Europe/Berlin', '--force'])),
  { name: 'werkbank-x', bump: 'minor', zone: 'Europe/Berlin', force: true });
assert.strictEqual(bb.argumente(['--zone=America/New_York']).bump, 'patch');
assert.strictEqual(bb.argumente(['--zone=America/New_York']).name, undefined, 'ohne Namen: aktueller Ordner');
assert.strictEqual(bb.argumente(['2.0.0', '--zone', 'UTC']).bump, '2.0.0');
// --register ohne --zone: eigene Meldung (C8); Bump angegeben oder nicht (Erstbau)
wirft(() => bb.argumente(['--register']), /--register braucht ebenfalls --zone/);
assert.strictEqual(bb.argumente(['werkbank-x', '--zone', 'UTC']).bumpAngegeben, false);
assert.strictEqual(bb.argumente(['werkbank-x', 'patch', '--zone', 'UTC']).bumpAngegeben, true);
// Netzfehler (C14): Code und tatsächlich verwendeter Host; ohne Host in der Ausgabe die konfigurierte Registry
const REG_ENV = { npm_config_registry: 'https://registry.firma.test/npm/' };
assert.deepStrictEqual(bb.netzFehler('npm error code ENOTFOUND\nnpm error request to https://registry.npmjs.invalid/typescript failed, reason: getaddrinfo ENOTFOUND registry.npmjs.invalid', REG_ENV),
  { code: 'ENOTFOUND', host: 'registry.npmjs.invalid' });
assert.deepStrictEqual(bb.netzFehler('npm error code EAI_AGAIN\nnpm error getaddrinfo EAI_AGAIN registry.npmjs.org', REG_ENV), { code: 'EAI_AGAIN', host: 'registry.npmjs.org' });
assert.deepStrictEqual(bb.netzFehler('npm error code E403\nnpm error 403 403 Forbidden - GET https://registry.npmjs.org/typescript', REG_ENV), { code: 'E403', host: 'registry.npmjs.org' });
assert.deepStrictEqual(bb.netzFehler('npm error code ETIMEDOUT\nnpm error network timeout', REG_ENV), { code: 'ETIMEDOUT', host: 'registry.firma.test' });
assert.deepStrictEqual(bb.netzFehler('connect ECONNREFUSED 127.0.0.1:4873', REG_ENV), { code: 'ECONNREFUSED', host: '127.0.0.1:4873' });
assert.deepStrictEqual(bb.netzFehler('Received HTTP/1.1 403 Forbidden from proxy', { NPM_CONFIG_REGISTRY: 'https://r.example.test' }), { code: 'HTTP 403', host: 'r.example.test' });
assert.strictEqual(bb.netzFehler("src/index.ts(3,1): error TS2322: Type 'string' is not assignable", REG_ENV), null);
// Versionen
assert.strictEqual(bb.neueVersion('1.2.3', 'patch'), '1.2.4');
assert.strictEqual(bb.neueVersion('1.2.3', 'minor'), '1.3.0');
assert.strictEqual(bb.neueVersion('1.2.3', 'major'), '2.0.0');
assert.strictEqual(bb.neueVersion('1.2.3', '4.5.6'), '4.5.6');
// Versions-Schutz: Format `JJJJ-MM-TT HH:MM vX.Y.Z`, auch mit CRLF; v1.0.1 ist nicht v1.0.10
const LOG = '2026-11-02 09:47 v1.0.0\r\n2026-11-10 14:05 v1.0.10\r\n';
assert.ok(bb.versionVergeben(LOG, '1.0.0'));
assert.ok(bb.versionVergeben(LOG, '1.0.10'));
assert.ok(!bb.versionVergeben(LOG, '1.0.1'));
assert.ok(!bb.versionVergeben('', '1.0.0'));
// Zeitstempel in der übergebenen Zone, unabhängig von der Systemzone
assert.strictEqual(bb.zeitstempel('Europe/Berlin', new Date('2026-07-01T10:05:00Z')), '2026-07-01 12:05');
assert.strictEqual(bb.zeitstempel('America/New_York', new Date('2026-07-01T10:05:00Z')), '2026-07-01 06:05');
assert.strictEqual(bb.zeitstempel('Europe/Berlin', new Date('2026-12-31T23:30:00Z')), '2027-01-01 00:30');
assert.strictEqual(bb.logZeile('UTC', '1.2.3', new Date('2026-03-04T05:06:00Z')), '2026-03-04 05:06 v1.2.3\n');
// Smoke-Test-Auswertung: id 0 mit result, id 1 mit mindestens einem Tool
const ANTWORT = (tools) => '{"jsonrpc":"2.0","id":0,"result":{"protocolVersion":"2025-06-18"}}\nlog-zeile\n' +
  JSON.stringify({ jsonrpc: '2.0', id: 1, result: { tools } }) + '\n';
assert.strictEqual(bb.smokeAuswerten(ANTWORT([{ name: 'a' }, { name: 'b' }])), 2);
wirft(() => bb.smokeAuswerten(ANTWORT([])), /tools\/list/);
wirft(() => bb.smokeAuswerten('{"jsonrpc":"2.0","id":0,"error":{}}\n'), /initialize/);
wirft(() => bb.smokeAuswerten(''), /initialize/);
// Register-Zeile: Pipe maskiert, Zeilenumbruch weg, leere Zelle —
const ZE = { name: 'werkbank-a', zweck: 'A | B\nC', version: '1.0.0', tools: ['x', 'y'], gebaut: '2026-01-01 10:00', status: '✓' };
assert.strictEqual(bb.registerZeile(ZE), '| werkbank-a | A \\| B C | 1.0.0 | x, y | 2026-01-01 10:00 | ✓ |');
assert.strictEqual(bb.registerZeile({ ...ZE, tools: [] }).split(' | ')[3], '—');
// Markerbereich: vorhandene Marker (auch EN) bleiben, Text außerhalb bleibt; ersetzen = true verwirft alte Zeilen
const mitEn = bb.registerText('# C\n<!-- REGISTER:START -->\n<!-- REGISTER:END -->\nRest\n', [ZE], false);
assert.match(mitEn, /^# C\n<!-- REGISTER:START -->\n\| Konnektor [^\n]*\n\|---[^\n]*\n\| werkbank-a [^\n]*\n<!-- REGISTER:END -->\nRest\n$/, mitEn);
const zwei = bb.registerText(mitEn, [{ ...ZE, name: 'werkbank-0' }, { ...ZE, version: '1.0.1' }], false);
assert.deepStrictEqual(zwei.split('\n').filter((z) => z.startsWith('| werkbank-')).map((z) => z.split(' | ').slice(0, 3).join(' | ')),
  ['| werkbank-0 | A \\| B C | 1.0.0', '| werkbank-a | A \\| B C | 1.0.1'], zwei);
assert.strictEqual((bb.registerText(zwei, [{ ...ZE, name: 'werkbank-c' }], true).match(/^\| werkbank-/gm) || []).length, 1);
// CRLF (Windows): Text außerhalb byte-genau, Markerbereich im Zeilenende der Datei, alte Zeilen erkannt
const mitCrlf = bb.registerText(crlf(zwei) + 'Notiz mit LF\n', [{ ...ZE, name: 'werkbank-b' }], false);
assert.strictEqual(mitCrlf, crlf(bb.registerText(zwei, [{ ...ZE, name: 'werkbank-b' }], false)) + 'Notiz mit LF\n', JSON.stringify(mitCrlf));
const v1Crlf = crlf('# A\n\n| alt |\n===== HOLDERBAUM-WERKSTATT · DATEI VOLLSTÄNDIG GELADEN =====\n');
assert.strictEqual(bb.registerText(v1Crlf, [ZE], false), crlf(bb.registerText(v1Crlf.replace(/\r/g, ''), [ZE], false)));
assert.strictEqual(bb.registerText('', [ZE], false), bb.registerText('', [ZE], false).replace(/\r/g, ''), 'neues Register: LF');

// Keine '/'-Literale in Dateipfaden (path.join mit Schrägstrich im Teilstück)
assert.doesNotMatch(lies(SKRIPT_DE).replace(/\.split\('\/'\)/g, ''), /path\.(join|resolve)\([^)\n]*'[^'\n]*\/[^'\n]*'/, 'Pfad-Literal mit /');

const BASIS = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-bauen-'));
// Frist des Smoke-Tests: ein Server, der nie antwortet, bricht nach der Frist ab
{
  const d = path.join(BASIS, 'haengt');
  fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, 'index.js'), 'setInterval(() => {}, 1000);\n');
  const start = Date.now();
  wirft(() => bb.smokeTest(d, 'index.js', 1500), /20 s/);
  assert.ok(Date.now() - start < 15000, 'Frist nicht eingehalten');
}

// ---------------------------------------------------------------- Bau offline (JavaScript-Konnektor, Ersatz für mcpb)

const ERSATZ = path.join(BASIS, 'mcpb-ersatz.js');
fs.writeFileSync(ERSATZ, `'use strict';
const fs = require('fs'); const path = require('path');
const [cmd, a, b] = process.argv.slice(2);
const alle = (d, r = '') => fs.readdirSync(path.join(d, r), { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? alle(d, r ? r + '/' + e.name : e.name) : [r ? r + '/' + e.name : e.name]);
if (cmd === 'pack') {
  const f = {}; for (const r of alle(a)) f[r] = fs.readFileSync(path.join(a, ...r.split('/'))).toString('base64');
  fs.writeFileSync(b, JSON.stringify(f));
} else if (cmd === 'unpack') {
  for (const [r, c] of Object.entries(JSON.parse(fs.readFileSync(a, 'utf8')))) {
    const p = path.join(b, ...r.split('/')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.from(c, 'base64'));
  }
} else process.exit(2);
`);
const SERVER = (tools) => `import { createInterface } from 'node:readline';
const TOOLS = ${JSON.stringify(tools)};
createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l); if (m.id === undefined) return;
  const result = m.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'werkbank-probe', version: "1.0.0" } }
    : m.method === 'tools/list' ? { tools: TOOLS } : {};
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\\n');
});
`;
// register: Inhalt des Registers (null: kein Rollen-Ordner); en: englische Struktur (Workbench/Connectors).
function werkbankMitKonnektor(name, tools, register = null, en = false) {
  const w = fs.mkdtempSync(path.join(BASIS, 'werkbank-'));
  const konn = en ? path.join(w, 'Workbench', 'Connectors') : path.join(w, 'Werkbank', 'Konnektoren');
  fs.mkdirSync(path.join(konn, 'bin'), { recursive: true });
  fs.copyFileSync(SKRIPT_DE, path.join(konn, 'bin', 'build-bundle.js'));
  const reg = en ? path.join(w, 'Workbench', 'Roles', 'BridgeBuilder', 'connections.md') : path.join(w, 'Werkbank', 'Rollen', 'Brueckenbauer', 'anbindungen.md');
  if (register !== null) { fs.mkdirSync(path.dirname(reg), { recursive: true }); fs.writeFileSync(reg, register); }
  const k = path.join(konn, name);
  fs.mkdirSync(k);
  fs.writeFileSync(path.join(k, 'manifest.json'), JSON.stringify({ manifest_version: '0.3', name, display_name: name, version: '1.0.0',
    description: 'Probe', author: { name: 'Test' }, server: { type: 'node', entry_point: 'server/index.mjs',
      mcp_config: { command: 'node', args: ['${__dirname}/server/index.mjs'] } } }, null, 2) + '\n');
  fs.writeFileSync(path.join(k, 'package.json'), JSON.stringify({ name, version: '1.0.0', type: 'module', dependencies: {} }, null, 2) + '\n');
  fs.writeFileSync(path.join(k, 'index.mjs'), SERVER(tools));
  return { w, konn, k, reg };
}
const TMP_BAU = path.join(BASIS, 'temp'); // eigenes Temp-Verzeichnis: Reste des Baus wären hier sichtbar
fs.mkdirSync(TMP_BAU);
const ENV = { ...process.env, TMPDIR: TMP_BAU, TEMP: TMP_BAU, TMP: TMP_BAU, BUILD_BUNDLE_MCPB: ERSATZ };
const bauen = (w, args, env = ENV, konn = path.join(w, 'Werkbank', 'Konnektoren')) => spawnSync(process.execPath, [path.join(konn, 'bin', 'build-bundle.js'), ...args],
  { cwd: w, encoding: 'utf8', env, timeout: 120000 });
const aussen = (t) => t.replace(/<!-- REGISTER:(ANFANG|START) -->[\s\S]*<!-- REGISTER:(ENDE|END) -->/, '<MARKER>');
const zeilenVon = (reg, name) => lies(reg).split(/\r?\n/).filter((z) => z.startsWith('| ' + name + ' |'));
const reste = () => fs.readdirSync(TMP_BAU).filter((x) => x.startsWith('konnektor-bau-'));
{
  const REG_VORHER = lies(REGISTER_DE) + '\nEigene Notiz unter dem Register.\n';
  const { w, konn, k, reg } = werkbankMitKonnektor('werkbank-probe', [{ name: 'probe', description: 'x', inputSchema: { type: 'object', properties: {} } }], REG_VORHER);
  // ohne --zone: Abbruch, nichts geschrieben
  const ohneZone = bauen(w, ['werkbank-probe']);
  assert.notStrictEqual(ohneZone.status, 0, 'ohne --zone');
  assert.match(ohneZone.stderr, /--zone/);
  assert.ok(!fs.existsSync(path.join(k, 'auslieferungen.log')));
  // erfolgreicher Bau (Bump ausdrücklich; Erstbau ohne Bump: eigener Block unten)
  const r = bauen(w, ['werkbank-probe', 'patch', '--zone', 'Europe/Berlin']);
  assert.strictEqual(r.status, 0, 'Bau offline: ' + r.stdout + r.stderr);
  assert.match(r.stdout, /✓ werkbank-probe v1\.0\.0 → v1\.0\.1, 1 Tools/, r.stdout);
  assert.strictEqual(JSON.parse(lies(path.join(k, 'manifest.json'))).version, '1.0.1');
  assert.strictEqual(JSON.parse(lies(path.join(k, 'package.json'))).version, '1.0.1');
  assert.match(lies(path.join(k, 'index.mjs')), /version: "1\.0\.1"/, 'serverInfo nicht nachgezogen');
  assert.ok(fs.existsSync(path.join(konn, 'Deliverables', 'werkbank-probe.mcpb')), 'Deliverable fehlt');
  assert.match(lies(path.join(k, 'auslieferungen.log')), /^\d{4}-\d\d-\d\d \d\d:\d\d v1\.0\.1\n$/, 'Log-Zeile');
  assert.ok(!fs.existsSync(path.join(k, 'node_modules')) && !fs.existsSync(path.join(k, 'dist')), 'Bauartefakte im Konnektor-Ordner');
  assert.deepStrictEqual(reste(), [], 'Temp-Verzeichnis nicht aufgeräumt');
  // Register: Zeile zwischen den Markern, Zeitstempel wie im Log, Text außerhalb unverändert
  assert.match(r.stdout, /✓ Register aktualisiert: /, r.stdout);
  const stempel = lies(path.join(k, 'auslieferungen.log')).slice(0, 16);
  assert.deepStrictEqual(zeilenVon(reg, 'werkbank-probe'), ['| werkbank-probe | Probe | 1.0.1 | probe | ' + stempel + ' | ✓ |'], lies(reg));
  assert.strictEqual(aussen(lies(reg)), aussen(REG_VORHER), 'Register: Text außerhalb der Marker verändert');
  assert.ok(einheitlich(aussen(lies(reg)).split('<MARKER>')[0] + lies(reg).match(/<!-- REGISTER:ANFANG -->[\s\S]*<!-- REGISTER:ENDE -->\r?\n/)[0], zeilenende(REG_VORHER)), 'Register: Zeilenende im Markerbereich');
  // Versions-Schutz: v1.0.1 steht im Log → Abbruch; --force baut trotzdem
  const doppelt = bauen(w, ['werkbank-probe', '1.0.1', '--zone', 'Europe/Berlin']);
  assert.notStrictEqual(doppelt.status, 0, 'Versions-Schutz');
  assert.match(doppelt.stderr, /v1\.0\.1 steht schon in auslieferungen\.log/);
  const erzwungen = bauen(w, ['werkbank-probe', '1.0.1', '--zone', 'UTC', '--force']);
  assert.strictEqual(erzwungen.status, 0, erzwungen.stderr);
  assert.match(erzwungen.stdout, /⚠ v1\.0\.1 wurde schon ausgeliefert \(--force\): gleiche Versionsnummer — Claude erkennt dieses Bundle nicht als Update/, erzwungen.stdout);
  assert.doesNotMatch(r.stdout, /⚠/, 'Warnung ohne --force: ' + r.stdout);
  assert.strictEqual(lies(path.join(k, 'auslieferungen.log')).trim().split('\n').length, 2);
  // Aufruf aus dem Konnektor-Ordner (npm run bundle): node ../bin/build-bundle.js minor --zone …
  const ausOrdner = spawnSync(process.execPath, [path.join('..', 'bin', 'build-bundle.js'), 'minor', '--zone', 'Europe/Berlin'], { cwd: k, encoding: 'utf8', env: ENV });
  assert.strictEqual(ausOrdner.status, 0, ausOrdner.stderr);
  assert.strictEqual(JSON.parse(lies(path.join(k, 'package.json'))).version, '1.1.0');
  assert.strictEqual(zeilenVon(reg, 'werkbank-probe').length, 1, 'Register: Zeile doppelt');
  assert.match(zeilenVon(reg, 'werkbank-probe')[0], /^\| werkbank-probe \| Probe \| 1\.1\.0 \| probe \| /);
  // Namensregel, display_name, 0-Runtime-Deps-Guard
  const pj = path.join(k, 'package.json');
  const pkg = JSON.parse(lies(pj));
  fs.writeFileSync(pj, JSON.stringify({ ...pkg, dependencies: { 'left-pad': '1.0.0' } }));
  assert.match(bauen(w, ['werkbank-probe', '--zone', 'UTC']).stderr, /Runtime-Dependency/);
  fs.writeFileSync(pj, JSON.stringify({ ...pkg, dependencies: { 'left-pad': '1.0.0' }, allowRuntimeDeps: true }));
  assert.doesNotMatch(bauen(w, ['werkbank-probe', '--zone', 'UTC', '--deliverables', path.join(BASIS, 'leer')]).stderr, /Runtime-Dependency \S* — Regel/);
  fs.writeFileSync(pj, JSON.stringify(pkg, null, 2) + '\n');
  const mf = path.join(k, 'manifest.json');
  const m = JSON.parse(lies(mf));
  fs.writeFileSync(mf, JSON.stringify({ ...m, display_name: 'Werkbank Probe' }));
  assert.match(bauen(w, ['werkbank-probe', '--zone', 'UTC']).stderr, /display_name/);
  fs.writeFileSync(mf, JSON.stringify({ ...m, name: 'probe' }));
  assert.match(bauen(w, ['werkbank-probe', '--zone', 'UTC']).stderr, /Namensregel/);
  fs.writeFileSync(mf, JSON.stringify(m, null, 2) + '\n');
  assert.deepStrictEqual(reste(), [], 'Temp-Verzeichnis nach Abbrüchen nicht aufgeräumt');
}
{
  // Smoke-Test rot (keine Tools): nichts ausgeliefert, keine Version geschrieben, Temp aufgeräumt
  const { w, konn, k, reg } = werkbankMitKonnektor('werkbank-leer', [], lies(REGISTER_DE));
  fs.mkdirSync(path.join(konn, 'Deliverables'));
  fs.writeFileSync(path.join(konn, 'Deliverables', 'werkbank-leer.mcpb'), 'alt\n');
  const r = bauen(w, ['werkbank-leer', '--zone', 'Europe/Berlin']);
  assert.notStrictEqual(r.status, 0, 'Smoke-Test rot erwartet');
  assert.match(r.stderr, /tools\/list/, r.stderr);
  assert.strictEqual(lies(path.join(konn, 'Deliverables', 'werkbank-leer.mcpb')), 'alt\n', 'Deliverable trotz rotem Smoke-Test ersetzt');
  assert.strictEqual(JSON.parse(lies(path.join(k, 'package.json'))).version, '1.0.0', 'Version trotz rotem Smoke-Test geschrieben');
  assert.ok(!fs.existsSync(path.join(k, 'auslieferungen.log')), 'Log trotz rotem Smoke-Test');
  assert.strictEqual(lies(reg), lies(REGISTER_DE), 'Register trotz rotem Smoke-Test');
  assert.deepStrictEqual(reste(), [], 'Temp-Verzeichnis nach Fehler nicht aufgeräumt');
}
{
  // Register v1.x ohne Marker: alte Tabelle bleibt, Abschnitt kommt ans Ende (vor die Endmarke)
  const V1 = '# Anbindungen\n\n| Programm | Was sie kann (Ziel) | Fähigkeiten | Stand | Version |\n|---|---|---|---|---|\n' +
    '| Trello | Karten lesen | karte-lesen | aktiv | 1.2.0 |\n===== HOLDERBAUM-WERKSTATT · DATEI VOLLSTÄNDIG GELADEN =====\n';
  const tools = [{ name: 'eins', description: 'x', inputSchema: { type: 'object', properties: {} } }, { name: 'zwei', description: 'y', inputSchema: { type: 'object', properties: {} } }];
  const { w, konn, k, reg } = werkbankMitKonnektor('werkbank-probe', tools, V1);
  const r = bauen(w, ['werkbank-probe', 'patch', '--zone', 'Europe/Berlin']);
  assert.strictEqual(r.status, 0, 'v1-Register: ' + r.stderr);
  const t = lies(reg);
  assert.ok(t.startsWith(V1.split('=====')[0]), 'v1-Register: alte Tabelle verändert\n' + t);
  assert.match(t, /\n## Register \(Bauskript\)\n\nWird vom Bauskript geschrieben, nicht von Hand\.\n\n<!-- REGISTER:ANFANG -->\n/, t);
  assert.match(t, /<!-- REGISTER:ENDE -->\n===== HOLDERBAUM-WERKSTATT · DATEI VOLLSTÄNDIG GELADEN =====\n$/, t);
  assert.match(zeilenVon(reg, 'werkbank-probe')[0], /\| 1\.0\.1 \| eins, zwei \| .* \| ✓ \|$/);
  // zweiter Bau: Abschnitt nicht doppelt
  assert.strictEqual(bauen(w, ['werkbank-probe', '--zone', 'Europe/Berlin']).status, 0);
  assert.strictEqual(lies(reg).split('<!-- REGISTER:ANFANG -->').length, 2, 'v1-Register: Abschnitt doppelt');
  const nachBau = lies(reg);

  // --register: Deliverables neu einlesen; Quelle ≠ Deliverable und fehlendes Deliverable → ⚠
  const mf = path.join(k, 'manifest.json');
  const m = JSON.parse(lies(mf));
  fs.writeFileSync(mf, JSON.stringify({ ...m, version: '1.0.9' }, null, 2) + '\n');
  const ohne = path.join(konn, 'werkbank-ohne');
  fs.mkdirSync(ohne);
  fs.writeFileSync(path.join(ohne, 'manifest.json'), JSON.stringify({ name: 'werkbank-ohne', version: '0.1.0', description: 'Ohne Datei' }));
  fs.mkdirSync(path.join(konn, '_vorlage'));
  fs.writeFileSync(path.join(konn, '_vorlage', 'manifest.json'), '{"name":"werkbank-KONNEKTOR_NAME","version":"1.0.0"}');
  const n = bauen(w, ['--register', '--zone', 'Europe/Berlin']);
  assert.strictEqual(n.status, 0, '--register: ' + n.stdout + n.stderr);
  assert.match(n.stdout, /✓ Register: 2 Konnektor\(en\), 2 mit ⚠ → /, n.stdout);
  const log = lies(path.join(k, 'auslieferungen.log')).trim().split('\n').pop().slice(0, 16);
  assert.deepStrictEqual(zeilenVon(reg, 'werkbank-probe'), ['| werkbank-probe | Probe | 1.0.2 | eins, zwei | ' + log + ' | ⚠ manifest.json 1.0.9 ≠ Deliverable 1.0.2 |'], lies(reg));
  assert.deepStrictEqual(zeilenVon(reg, 'werkbank-ohne'), ['| werkbank-ohne | Ohne Datei | 0.1.0 | — | — | ⚠ kein Deliverable |'], lies(reg));
  assert.strictEqual(zeilenVon(reg, 'werkbank-KONNEKTOR_NAME').length, 0, '--register: Vorlage im Register');
  assert.strictEqual(aussen(lies(reg)), aussen(nachBau), '--register: Text außerhalb der Marker verändert');
  assert.strictEqual(JSON.parse(lies(mf)).version, '1.0.9', '--register hat gebaut');
  fs.writeFileSync(mf, JSON.stringify(m, null, 2) + '\n');
  assert.strictEqual(bauen(w, ['--register', '--zone', 'UTC']).status, 0);
  assert.match(zeilenVon(reg, 'werkbank-probe')[0], /\| ✓ \|$/, lies(reg));
  assert.deepStrictEqual(reste(), [], '--register: Temp-Verzeichnis nicht aufgeräumt');
}
{
  // Ohne Rollen-Ordner: Bau gelingt, Register wird nicht angelegt; --register bricht ab
  const { w, k } = werkbankMitKonnektor('werkbank-probe', [{ name: 'p', description: 'x', inputSchema: { type: 'object', properties: {} } }]);
  const r = bauen(w, ['werkbank-probe', '--zone', 'UTC']);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /⚠ Register nicht geschrieben: Rollen-Ordner fehlt/, r.stdout);
  assert.ok(!fs.existsSync(path.join(w, 'Werkbank', 'Rollen')), 'Rollen-Ordner angelegt');
  const n = bauen(w, ['--register', '--zone', 'UTC']);
  assert.notStrictEqual(n.status, 0);
  assert.match(n.stderr, /Rollen-Ordner fehlt/);
  assert.ok(fs.existsSync(path.join(k, 'auslieferungen.log')));
}
{
  // Englische Werkbank: Workbench/Connectors, Register connections.md mit START/END
  const { w, konn, reg } = werkbankMitKonnektor('werkbank-probe', [{ name: 'probe', description: 'x', inputSchema: { type: 'object', properties: {} } }], lies(REGISTER_EN), true);
  const r = bauen(w, ['werkbank-probe', 'patch', '--zone', 'Europe/London'], ENV, konn);
  assert.strictEqual(r.status, 0, 'EN: ' + r.stderr);
  const ohneZone = bauen(w, ['--register'], ENV, konn);
  assert.notStrictEqual(ohneZone.status, 0);
  assert.match(ohneZone.stderr, /--register needs --zone/, 'EN: ' + ohneZone.stderr);
  assert.match(r.stdout, /✓ Register updated: /, r.stdout);
  const nlEn = zeilenende(lies(REGISTER_EN));
  assert.ok(einheitlich(lies(reg), nlEn), 'EN: Zeilenende gemischt');
  assert.match(lies(reg).split(nlEn).join('\n'), /<!-- REGISTER:START -->\n\| Connector \| Purpose \| Version \| Capabilities \| Built \| Status \|\n\|---\|---\|---\|---\|---\|---\|\n\| werkbank-probe \| Probe \| 1\.0\.1 \| probe \| [^|]+ \| ✓ \|\n<!-- REGISTER:END -->/, lies(reg));
  assert.strictEqual(aussen(lies(reg)), aussen(lies(REGISTER_EN)), 'EN: Text außerhalb der Marker verändert');
  assert.match(r.stdout, /→ smoke test\n/, 'EN: Fortschritt nicht englisch: ' + r.stdout);
  const k = path.join(konn, 'werkbank-probe');
  assert.match(lies(path.join(k, 'deliveries.log')), /^\d{4}-\d\d-\d\d \d\d:\d\d v1\.0\.1\n$/, 'EN: deliveries.log');
  assert.ok(!fs.existsSync(path.join(k, 'auslieferungen.log')), 'EN: auslieferungen.log angelegt');
}
{
  // EN-Konnektor aus v1.x mit auslieferungen.log: Versions-Schutz liest es, beim ersten Eintrag wird es deliveries.log
  const { w, konn, k, reg } = werkbankMitKonnektor('werkbank-alt', [{ name: 'alt', description: 'x', inputSchema: { type: 'object', properties: {} } }], lies(REGISTER_EN), true);
  const ALT = '2026-11-02 09:47 v1.0.0\n2026-11-10 14:05 v1.0.1\n';
  fs.writeFileSync(path.join(k, 'auslieferungen.log'), ALT);
  const doppelt = bauen(w, ['werkbank-alt', '--zone', 'UTC'], ENV, konn);
  assert.notStrictEqual(doppelt.status, 0, 'EN v1.x: Versions-Schutz');
  assert.match(doppelt.stderr, /v1\.0\.1 is already in deliveries\.log/, doppelt.stderr);
  const r = bauen(w, ['werkbank-alt', '1.0.2', '--zone', 'UTC'], ENV, konn);
  assert.strictEqual(r.status, 0, 'EN v1.x: ' + r.stderr);
  assert.ok(!fs.existsSync(path.join(k, 'auslieferungen.log')), 'EN v1.x: auslieferungen.log nicht umbenannt');
  assert.match(lies(path.join(k, 'deliveries.log')), new RegExp('^' + ALT + '\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d v1\\.0\\.2\\n$'), 'EN v1.x: Log');
  // --register: Zeitpunkt aus deliveries.log
  const n = bauen(w, ['--register', '--zone', 'UTC'], ENV, konn);
  assert.strictEqual(n.status, 0, n.stderr);
  const stempel = lies(path.join(k, 'deliveries.log')).trim().split('\n').pop().slice(0, 16);
  assert.deepStrictEqual(zeilenVon(reg, 'werkbank-alt'), ['| werkbank-alt | Probe | 1.0.2 | alt | ' + stempel + ' | ✓ |'], lies(reg));
}
{
  // CRLF-Dateien (Windows-Checkout, Windows-Editor): Register, manifest.json, package.json und Log behalten CRLF;
  // Log ohne Zeilenumbruch am Ende: neue Zeile beginnt in einer eigenen Zeile.
  const { w, k, reg } = werkbankMitKonnektor('werkbank-crlf', [{ name: 'c', description: 'x', inputSchema: { type: 'object', properties: {} } }], crlf(lies(REGISTER_DE)));
  for (const f of ['manifest.json', 'package.json']) fs.writeFileSync(path.join(k, f), crlf(lies(path.join(k, f))));
  fs.writeFileSync(path.join(k, 'auslieferungen.log'), '2026-11-02 09:47 v1.0.0');
  const vorher = lies(reg);
  const r = bauen(w, ['werkbank-crlf', '--zone', 'UTC']);
  assert.strictEqual(r.status, 0, 'CRLF: ' + r.stdout + r.stderr);
  for (const f of ['manifest.json', 'package.json']) {
    assert.strictEqual(JSON.parse(lies(path.join(k, f))).version, '1.0.1', f);
    assert.ok(einheitlich(lies(path.join(k, f)), '\r\n'), 'CRLF: ' + f + ' nicht mehr CRLF');
  }
  assert.match(lies(path.join(k, 'auslieferungen.log')), /^2026-11-02 09:47 v1\.0\.0\n\d{4}-\d\d-\d\d \d\d:\d\d v1\.0\.1\n$/, 'CRLF: Log ohne Zeilenende');
  fs.writeFileSync(path.join(k, 'auslieferungen.log'), crlf(lies(path.join(k, 'auslieferungen.log'))));
  assert.strictEqual(bauen(w, ['werkbank-crlf', '--zone', 'UTC']).status, 0);
  assert.match(lies(path.join(k, 'auslieferungen.log')), /^(\S+ \S+ v1\.0\.\d\r\n){3}$/, 'CRLF: Log-Zeilenende');
  assert.strictEqual(aussen(lies(reg)), aussen(vorher), 'CRLF: Text außerhalb der Marker verändert');
  assert.ok(einheitlich(lies(reg), '\r\n'), 'CRLF: Register mit LF-Zeilen');
  assert.deepStrictEqual(zeilenVon(reg, 'werkbank-crlf').map((z) => z.split(' | ')[2]), ['1.0.2']);
}
{
  // Erster Bau (C8): kein Log-Eintrag, kein Deliverable, kein Bump → Version der Vorlage (1.0.0) bleibt
  const { w, konn, k, reg } = werkbankMitKonnektor('werkbank-neu', [{ name: 'n', description: 'x', inputSchema: { type: 'object', properties: {} } }], lies(REGISTER_DE));
  const r = bauen(w, ['werkbank-neu', '--zone', 'UTC']);
  assert.strictEqual(r.status, 0, 'Erstbau: ' + r.stdout + r.stderr);
  assert.match(r.stdout, /✓ werkbank-neu v1\.0\.0 \(erster Bau\), 1 Tools, Deliverable angelegt: /, r.stdout);
  for (const f of ['manifest.json', 'package.json']) assert.strictEqual(JSON.parse(lies(path.join(k, f))).version, '1.0.0', 'Erstbau: ' + f);
  assert.match(lies(path.join(k, 'auslieferungen.log')), /^\d{4}-\d\d-\d\d \d\d:\d\d v1\.0\.0\n$/, 'Erstbau: Log');
  assert.match(zeilenVon(reg, 'werkbank-neu')[0], /^\| werkbank-neu \| Probe \| 1\.0\.0 \| n \| /);
  // zweiter Bau ohne Bump: patch
  const z = bauen(w, ['werkbank-neu', '--zone', 'UTC']);
  assert.match(z.stdout, /✓ werkbank-neu v1\.0\.0 → v1\.0\.1, /, z.stdout);
  // Deliverable vorhanden, aber kein Log (z. B. von Hand gebaut): kein Erstbau, es wird gebumpt
  const b = werkbankMitKonnektor('werkbank-alt', [{ name: 'a', description: 'x', inputSchema: { type: 'object', properties: {} } }]);
  fs.mkdirSync(path.join(b.konn, 'Deliverables'));
  fs.writeFileSync(path.join(b.konn, 'Deliverables', 'werkbank-alt.mcpb'), 'alt\n');
  const d = bauen(b.w, ['werkbank-alt', '--zone', 'UTC']);
  assert.match(d.stdout, /✓ werkbank-alt v1\.0\.0 → v1\.0\.1, /, d.stdout + d.stderr);
  // --register ohne --zone: klare Meldung, nichts geschrieben
  const vorher = lies(reg);
  const n = bauen(w, ['--register']);
  assert.notStrictEqual(n.status, 0);
  assert.match(n.stderr, /^✗ --register braucht ebenfalls --zone <Zeitzone>/, n.stderr);
  assert.strictEqual(lies(reg), vorher, '--register ohne --zone: Register geschrieben');
}
{
  // Netzfehler (C14): „✗ Netz: <host> nicht erreichbar" mit dem Host aus der Ausgabe bzw. der konfigurierten Registry;
  // nichts ausgeliefert, nichts geschrieben, Temp aufgeräumt.
  const NETZ = path.join(BASIS, 'mcpb-netz.js');
  fs.writeFileSync(NETZ, "process.stderr.write(process.env.NETZ_TEXT + '\\n'); process.exit(1);\n");
  const tools = [{ name: 'n', description: 'x', inputSchema: { type: 'object', properties: {} } }];
  for (const [en, text, reg, erwartet] of [
    [false, 'npm error code E403\nnpm error 403 403 Forbidden - GET https://registry.npmjs.invalid/@anthropic-ai%2fmcpb - host is not on the allow list', '',
      /^✗ Netz: registry\.npmjs\.invalid nicht erreichbar \(E403, bei mcpb pack stage werkbank-netz\.mcpb\)\.\n[\s\S]*host is not on the allow list/],
    [false, 'npm error code ETIMEDOUT\nnpm error network timeout', 'https://registry.firma.test/',
      /^✗ Netz: registry\.firma\.test nicht erreichbar \(ETIMEDOUT, /],
    [true, 'npm error code EAI_AGAIN\nnpm error request to https://registry.npmjs.org/x failed, reason: getaddrinfo EAI_AGAIN registry.npmjs.org', '',
      /^✗ Network: registry\.npmjs\.org not reachable \(EAI_AGAIN, during mcpb pack /],
  ]) {
    const { w, konn, k } = werkbankMitKonnektor('werkbank-netz', tools, null, en);
    const env = { ...ENV, BUILD_BUNDLE_MCPB: NETZ, NETZ_TEXT: text, npm_config_registry: reg };
    const r = bauen(w, ['werkbank-netz', '--zone', 'UTC'], env, konn);
    assert.notStrictEqual(r.status, 0, 'Netz: ' + text);
    assert.match(r.stderr, erwartet, r.stderr);
    assert.ok(!fs.existsSync(path.join(konn, 'Deliverables')), 'Netz: Deliverable');
    assert.ok(!fs.existsSync(path.join(k, en ? 'deliveries.log' : 'auslieferungen.log')), 'Netz: Log');
    assert.strictEqual(JSON.parse(lies(path.join(k, 'package.json'))).version, '1.0.0', 'Netz: Version');
    assert.deepStrictEqual(reste(), [], 'Netz: Temp-Verzeichnis nicht aufgeräumt');
  }
}
console.log('bauen: offline ok');

// ---------------------------------------------------------------- Bau online (_vorlage, echtes mcpb)

if (process.env.WERKBANK_OHNE_NETZ === '1') {
  console.log('bauen: online ausgelassen (WERKBANK_OHNE_NETZ=1)');
} else {
  const w = fs.mkdtempSync(path.join(BASIS, 'online-'));
  const konn = path.join(w, 'Werkbank', 'Konnektoren');
  fs.mkdirSync(path.join(konn, 'bin'), { recursive: true });
  fs.copyFileSync(SKRIPT_DE, path.join(konn, 'bin', 'build-bundle.js'));
  const k = path.join(konn, 'werkbank-probe');
  const kopie = (von, nach) => {
    fs.mkdirSync(nach, { recursive: true });
    for (const e of fs.readdirSync(von, { withFileTypes: true })) {
      if (e.isDirectory()) kopie(path.join(von, e.name), path.join(nach, e.name));
      else fs.writeFileSync(path.join(nach, e.name), lies(path.join(von, e.name)).replace(/KONNEKTOR_NAME/g, 'probe'));
    }
  };
  kopie(VORLAGE_DE, k);
  const reg = path.join(w, 'Werkbank', 'Rollen', 'Brueckenbauer', 'anbindungen.md');
  fs.mkdirSync(path.dirname(reg), { recursive: true });
  fs.writeFileSync(reg, lies(REGISTER_DE));
  fs.writeFileSync(path.join(k, 'src', 'tools', 'echo.ts'), 'import type { Tool } from "../mcp.js";\n\n' +
    'export const echoTool: Tool = {\n  definition: {\n    name: "echo",\n    description: "Gibt den Text zurück.",\n' +
    '    inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },\n  },\n' +
    '  execute: (args) => ({ content: [{ type: "text", text: String(args.text ?? "") }] }),\n};\n');
  const idx = path.join(k, 'src', 'index.ts');
  const t = lies(idx);
  assert.ok(t.includes('// beispielTool,'), 'index.ts der Vorlage: Platzhalter fehlt');
  fs.writeFileSync(idx, t.replace('import { loadConfig, requireToken } from "./config.js";',
    'import { loadConfig, requireToken } from "./config.js";\nimport { echoTool } from "./tools/echo.js";').replace('  // beispielTool,', '  echoTool,'));
  const env = { ...process.env, TMPDIR: TMP_BAU, TEMP: TMP_BAU, TMP: TMP_BAU };
  delete env.BUILD_BUNDLE_MCPB;
  const r = spawnSync(process.execPath, [path.join(konn, 'bin', 'build-bundle.js'), 'werkbank-probe', '--zone', 'Europe/Berlin'],
    { cwd: w, encoding: 'utf8', env, timeout: 600000 });
  assert.strictEqual(r.status, 0, 'Bau online: ' + r.stdout + '\n' + r.stderr + (r.error ? '\n' + r.error.message : ''));
  // Erster Bau aus der Vorlage: 1.0.0 (C8)
  assert.match(r.stdout, /✓ werkbank-probe v1\.0\.0 \(erster Bau\), 1 Tools/, r.stdout);
  const datei = path.join(konn, 'Deliverables', 'werkbank-probe.mcpb');
  assert.strictEqual(fs.readFileSync(datei).subarray(0, 2).toString(), 'PK', 'Deliverable ist kein ZIP');
  assert.strictEqual(JSON.parse(lies(path.join(k, 'manifest.json'))).version, '1.0.0');
  assert.strictEqual(JSON.parse(lies(path.join(k, 'package.json'))).version, '1.0.0');
  assert.match(lies(path.join(k, 'auslieferungen.log')), /^\d{4}-\d\d-\d\d \d\d:\d\d v1\.0\.0\n$/);
  assert.ok(!fs.existsSync(path.join(k, 'node_modules')) && !fs.existsSync(path.join(k, 'dist')), 'node_modules/dist im Konnektor-Ordner (E13)');
  assert.deepStrictEqual(reste(), [], 'Temp-Verzeichnis nicht aufgeräumt');
  assert.match(zeilenVon(reg, 'werkbank-probe')[0] || '', /^\| werkbank-probe \| [^|]+ \| 1\.0\.0 \| echo \| [^|]+ \| ✓ \|$/, lies(reg));
  // --register mit echtem `mcpb unpack`
  const n = spawnSync(process.execPath, [path.join(konn, 'bin', 'build-bundle.js'), '--register', '--zone', 'Europe/Berlin'],
    { cwd: w, encoding: 'utf8', env, timeout: 600000 });
  assert.strictEqual(n.status, 0, '--register online: ' + n.stdout + '\n' + n.stderr);
  assert.match(n.stdout, /✓ Register: 1 Konnektor\(en\), 0 mit ⚠/, n.stdout);
  assert.match(zeilenVon(reg, 'werkbank-probe')[0] || '', /\| 1\.0\.0 \| echo \| [^|]+ \| ✓ \|$/, lies(reg));
  assert.deepStrictEqual(reste(), [], '--register online: Temp-Verzeichnis nicht aufgeräumt');
  console.log('bauen: online ok (' + process.platform + ')');
}
fs.rmSync(BASIS, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
