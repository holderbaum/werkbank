#!/usr/bin/env node
'use strict';
// Baut EINEN Konnektor als MCPB-Bundle. Nur Node-Builtins; läuft unter Windows, macOS und Linux.
// Builds ONE connector as an MCPB bundle. Node built-ins only; runs on Windows, macOS and Linux.
//
// Aufruf aus dem Werkbank-Root / call from the workbench root:
//   node Werkbank/Konnektoren/bin/build-bundle.js <name> [patch|minor|major|x.y.z] --zone <IANA> [--force]
//   node Workbench/Connectors/bin/build-bundle.js <name> [patch|minor|major|x.y.z] --zone <IANA> [--force]
// oder aus dem Konnektor-Ordner / or from the connector folder:  node ../bin/build-bundle.js [bump] --zone <IANA>
// Nur das Register neu schreiben / register only (baut nichts / builds nothing):
//   node Werkbank/Konnektoren/bin/build-bundle.js --register --zone <IANA>
//
// Garantiert / guarantees:
//   1. Ordnername == manifest.json "name" (== "display_name", falls gesetzt) == werkbank-<produkt>.
//   2. 0 Runtime-Dependencies — Ausnahme nur mit "allowRuntimeDeps": true in package.json.
//   3. Eine Version in package.json und manifest.json (Patch-/Minor-Bump).
//      Erster Bau (kein Log-Eintrag, kein Deliverable, kein Bump angegeben): Version bleibt (Vorlage 1.0.0).
//      First build (no log entry, no deliverable, no bump given): version stays (template 1.0.0).
//   4. Keine Version zweimal (auslieferungen.log, EN deliveries.log; Zeilen `JJJJ-MM-TT HH:MM vX.Y.Z`). Override: --force
//      (mit Warnung: gleiche Versionsnummer, Claude erkennt das Bundle nicht als Update).
//      EN liest auch auslieferungen.log (Konnektoren aus v1.x) und benennt sie beim ersten Eintrag in deliveries.log um.
//   5. Bau in einer Temp-Kopie der Quelle: node_modules entsteht nie im Konnektor-Ordner.
//   6. Smoke-Test des per `mcpb unpack` entpackten Bundles (initialize + tools/list, mindestens ein Tool, 20 s).
//      Erst danach werden Versionen geschrieben, das Deliverable ersetzt und das Log ergänzt.
//   7. Das Temp-Verzeichnis wird auch bei Fehlern entfernt.
//   8. Danach die Zeile des Konnektors im Register (Werkbank/Rollen/Brueckenbauer/anbindungen.md, EN
//      Workbench/Roles/BridgeBuilder/connections.md; Werkbank-Wurzel = zwei Ebenen über dem Konnektoren-Ordner),
//      nur zwischen den Markern REGISTER:ANFANG/ENDE (EN START/END). Text außerhalb bleibt; ohne Marker
//      (Register v1.x) kommt der Abschnitt ans Ende. Spalten: Konnektor | Zweck | Version | Fähigkeiten | Gebaut | Status.
//   --register: baut nichts, liest alle Deliverables (mcpb unpack + tools/list, je 20 s) und schreibt den
//      Markerbereich vollständig neu. Status ⚠, wenn Deliverable-Version ≠ manifest.json oder Deliverable fehlt.
// Optionen: --zone <IANA> (Pflicht, auch für --register; Zeitzone aus der KONTEXT.md), --force, --deliverables <ordner>, --en, --register.
// Netzfehler bei npm/npx (ENOTFOUND, EAI_AGAIN, ECONNREFUSED, ETIMEDOUT, E403/E407, HTTP 403/407) melden sich als
// „✗ Netz: <host> nicht erreichbar" (EN „✗ Network: <host> not reachable"), Host aus der Ausgabe, sonst die Registry.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const MCPB = '@anthropic-ai/mcpb@2.1.2';
const WIN = process.platform === 'win32';
const FRIST_MS = 20000;
const BUMPS = ['patch', 'minor', 'major'];
const AUSGESCHLOSSEN = new Set(['node_modules', 'dist', '.git', '.DS_Store']);

const EN = process.argv.includes('--en') || path.basename(path.dirname(__dirname)) === 'Connectors';
// Auslieferungs-Log je Konnektor. EN-Konnektoren aus v1.x haben noch auslieferungen.log.
const LOG = EN ? 'deliveries.log' : 'auslieferungen.log';
const LOG_ALT = 'auslieferungen.log';
const logPfade = (konn) => [...new Set([LOG, LOG_ALT])].map((n) => path.join(konn, n));
const T = EN ? {
  keinManifest: 'No manifest.json in ', keinPackage: 'No package.json in ',
  keinKonnektor: 'Connector not found: ',
  name: (o, m) => "Folder '" + o + "' ≠ manifest name '" + m + "'. Naming rule: identical, werkbank-<product>.",
  praefix: (m) => "Name '" + m + "' does not start with werkbank-.",
  anzeige: (d, m) => "display_name '" + d + "' ≠ name '" + m + "'. Claude builds the tool prefix from display_name — set both identical.",
  deps: (n) => n + ' runtime dependency(ies) — the rule is 0. Exception: "allowRuntimeDeps": true plus a reason in the connector\'s CONTEXT.md.',
  bump: (b) => 'Invalid bump: ' + b + ' (patch, minor, major or x.y.z).',
  zoneFehlt: '--zone <time zone> is required (time zone from the workbench CONTEXT.md, e.g. Europe/Berlin).',
  zoneFehltRegister: '--register needs --zone <time zone> too (for the "Built" column; time zone from the workbench CONTEXT.md, e.g. Europe/Berlin).',
  zoneFalsch: (z) => 'Unknown time zone: ' + z,
  vergeben: (v) => 'v' + v + ' is already in deliveries.log. Bump higher (or --force after approval).',
  einstieg: 'manifest.json has no server.entry_point.',
  tsc: 'typescript is missing from devDependencies.',
  befehl: (b) => 'Failed: ' + b,
  init: 'Smoke test: initialize failed.',
  tools: 'Smoke test: tools/list empty or invalid.',
  frist: 'Smoke test: no answer within 20 s.',
  fertig: (n, a, v, t, p) => n + ' v' + a + ' → v' + v + ', ' + t + ' tool(s), deliverable replaced: ' + p,
  fertigErst: (n, v, t, p) => n + ' v' + v + ' (first build), ' + t + ' tool(s), deliverable created: ' + p,
  forceWarnung: (v) => 'v' + v + ' was already delivered (--force): same version number — Claude does not recognise this bundle as an update. ' +
    'Whoever has v' + v + ' installed must remove it and install it again; otherwise bump higher.',
  netz: (h, c, b) => 'Network: ' + h + ' not reachable (' + c + ', during ' + b + ').',
  register: (p) => 'Register updated: ' + p,
  registerFehlt: (d) => 'Register not written: role folder missing (' + d + ').',
  registerFehler: (p, m) => 'Register not written (' + p + '): ' + m,
  registerFertig: (n, w, p) => 'Register: ' + n + ' connector(s), ' + w + ' with ⚠ → ' + p,
  kopf: ['Connector', 'Purpose', 'Version', 'Capabilities', 'Built', 'Status'],
  ueberschrift: '# Connections', abschnitt: '## Register (build script)', satz: 'Written by the build script, not by hand.',
  keinDeliverable: '⚠ no deliverable',
  abweichung: (q, d) => '⚠ manifest.json ' + q + ' ≠ deliverable ' + d,
  testRot: '⚠ tools/list failed',
  smoke: 'smoke test',
} : {
  keinManifest: 'Kein manifest.json in ', keinPackage: 'Kein package.json in ',
  keinKonnektor: 'Konnektor nicht gefunden: ',
  name: (o, m) => "Ordner '" + o + "' ≠ manifest name '" + m + "'. Namensregel: identisch, werkbank-<produkt>.",
  praefix: (m) => "Name '" + m + "' beginnt nicht mit werkbank-.",
  anzeige: (d, m) => "display_name '" + d + "' ≠ name '" + m + "'. Claude baut den Tool-Präfix aus display_name — beide identisch setzen.",
  deps: (n) => n + ' Runtime-Dependency(s) — Regel ist 0. Ausnahme: "allowRuntimeDeps": true + Begründung in der KONTEXT.md des Konnektors.',
  bump: (b) => 'Ungültiger Bump: ' + b + ' (patch, minor, major oder x.y.z).',
  zoneFehlt: '--zone <Zeitzone> ist Pflicht (Zeitzone aus der KONTEXT.md der Werkbank, z. B. Europe/Berlin).',
  zoneFehltRegister: '--register braucht ebenfalls --zone <Zeitzone> (für die Spalte „Gebaut“; Zeitzone aus der KONTEXT.md der Werkbank, z. B. Europe/Berlin).',
  zoneFalsch: (z) => 'Unbekannte Zeitzone: ' + z,
  vergeben: (v) => 'v' + v + ' steht schon in auslieferungen.log. Höher bumpen (oder --force nach Freigabe).',
  einstieg: 'manifest.json ohne server.entry_point.',
  tsc: 'typescript fehlt in devDependencies.',
  befehl: (b) => 'Fehlgeschlagen: ' + b,
  init: 'Smoke-Test: initialize fehlgeschlagen.',
  tools: 'Smoke-Test: tools/list leer oder fehlerhaft.',
  frist: 'Smoke-Test: keine Antwort innerhalb von 20 s.',
  fertig: (n, a, v, t, p) => n + ' v' + a + ' → v' + v + ', ' + t + ' Tools, Deliverable ersetzt: ' + p,
  fertigErst: (n, v, t, p) => n + ' v' + v + ' (erster Bau), ' + t + ' Tools, Deliverable angelegt: ' + p,
  forceWarnung: (v) => 'v' + v + ' wurde schon ausgeliefert (--force): gleiche Versionsnummer — Claude erkennt dieses Bundle nicht als Update. ' +
    'Wer v' + v + ' installiert hat, muss es entfernen und neu installieren; sonst höher bumpen.',
  netz: (h, c, b) => 'Netz: ' + h + ' nicht erreichbar (' + c + ', bei ' + b + ').',
  register: (p) => 'Register aktualisiert: ' + p,
  registerFehlt: (d) => 'Register nicht geschrieben: Rollen-Ordner fehlt (' + d + ').',
  registerFehler: (p, m) => 'Register nicht geschrieben (' + p + '): ' + m,
  registerFertig: (n, w, p) => 'Register: ' + n + ' Konnektor(en), ' + w + ' mit ⚠ → ' + p,
  kopf: ['Konnektor', 'Zweck', 'Version', 'Fähigkeiten', 'Gebaut', 'Status'],
  ueberschrift: '# Anbindungen', abschnitt: '## Register (Bauskript)', satz: 'Wird vom Bauskript geschrieben, nicht von Hand.',
  keinDeliverable: '⚠ kein Deliverable',
  abweichung: (q, d) => '⚠ manifest.json ' + q + ' ≠ Deliverable ' + d,
  testRot: '⚠ tools/list fehlgeschlagen',
  smoke: 'Smoke-Test',
};

class Abbruch extends Error {}
const fehler = (text) => { throw new Abbruch(text); };
const liesJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
// Zeilenende einer vorhandenen Datei (erstes Vorkommen; CRLF z. B. nach Git-Checkout unter Windows), sonst LF.
const zeilenende = (text) => { const m = /\r?\n/.exec(String(text || '')); return m ? m[0] : '\n'; };
// JSON schreiben; eine vorhandene Datei behält ihr Zeilenende.
const schreibJson = (p, j) => {
  const nl = fs.existsSync(p) ? zeilenende(fs.readFileSync(p, 'utf8')) : '\n';
  fs.writeFileSync(p, JSON.stringify(j, null, 2).replace(/\n/g, nl) + nl);
};
// Zeile an ein Log anhängen, im Zeilenende des Logs; fehlt am Ende der Zeilenumbruch, kommt er davor.
function logAnhaengen(p, zeile) {
  const alt = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  const nl = zeilenende(alt);
  fs.appendFileSync(p, (alt && !/\n$/.test(alt) ? nl : '') + zeile.replace(/\r?\n/g, nl));
}

// ---------------------------------------------------------------- Argumente

function argumente(argv) {
  const a = { positionen: [], zone: null, force: false, deliverables: null, register: false };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === '--zone') a.zone = argv[++i] || null;
    else if (x.startsWith('--zone=')) a.zone = x.slice(7);
    else if (x === '--force') a.force = true;
    else if (x === '--deliverables') a.deliverables = argv[++i] || null;
    else if (x === '--register') a.register = true;
    else if (x === '--en') continue;
    else if (!x.startsWith('--')) a.positionen.push(x);
  }
  const istBump = (x) => BUMPS.includes(x) || /^\d+\.\d+\.\d+$/.test(x);
  if (a.positionen.length && !istBump(a.positionen[0])) a.name = a.positionen.shift();
  a.bumpAngegeben = a.positionen.length > 0;
  a.bump = a.positionen.shift() || 'patch';
  if (!istBump(a.bump)) fehler(T.bump(a.bump));
  if (!a.zone) fehler(a.register ? T.zoneFehltRegister : T.zoneFehlt);
  pruefeZone(a.zone);
  return a;
}

function pruefeZone(zone) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(new Date()); } catch (e) { fehler(T.zoneFalsch(zone)); }
}

// Konnektor-Ordner: <bin>/../<name>, sonst der aktuelle Ordner.
function konnektorOrdner(name, cwd = process.cwd()) {
  const dir = name ? path.join(__dirname, '..', name) : cwd;
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) fehler(T.keinKonnektor + dir);
  return path.resolve(dir);
}

// ---------------------------------------------------------------- Versionen, Log

function neueVersion(alt, bump) {
  if (/^\d+\.\d+\.\d+$/.test(bump)) return bump;
  let [a, b, c] = alt.split('.').map((x) => parseInt(x, 10) || 0);
  if (bump === 'major') { a++; b = 0; c = 0; } else if (bump === 'minor') { b++; c = 0; } else if (bump === 'patch') c++;
  else fehler(T.bump(bump));
  return a + '.' + b + '.' + c;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function versionVergeben(logText, version) {
  const re = new RegExp('^\\S+ \\S+ v' + escape(version) + '(\\s|$)');
  return logText.replace(/\r\n/g, '\n').split('\n').some((z) => re.test(z));
}

// `JJJJ-MM-TT HH:MM` in der übergebenen Zone (IANA), unabhängig von der Systemzone.
function zeitstempel(zone, datum = new Date()) {
  const t = {};
  for (const p of new Intl.DateTimeFormat('en-US', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(datum)) t[p.type] = p.value;
  return t.year + '-' + t.month + '-' + t.day + ' ' + (t.hour === '24' ? '00' : t.hour) + ':' + t.minute;
}
const logZeile = (zone, version, datum) => zeitstempel(zone, datum) + ' v' + version + '\n';

// Hart eingetragene Versionen (serverInfo) von alt auf neu ziehen.
function patchVersion(datei, alt, neu) {
  if (!fs.existsSync(datei)) return;
  const re = new RegExp('version:\\s*"' + escape(alt) + '"', 'g');
  const t = fs.readFileSync(datei, 'utf8');
  const n = t.replace(re, 'version: "' + neu + '"');
  if (n !== t) fs.writeFileSync(datei, n);
}

// ---------------------------------------------------------------- Prozesse

// Netzfehler in der Ausgabe von npm/npx: { code, host } oder null. Host: der Name hinter ENOTFOUND/EAI_AGAIN/
// ECONNREFUSED/ETIMEDOUT, sonst der erste URL-Host der Ausgabe, sonst die konfigurierte Registry
// (npm_config_registry bzw. `npm config get registry`), sonst registry.npmjs.org.
const NETZ_CODE = /\b(ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|E403|E407)\b/;
const NETZ_HTTP = /\b(?:HTTP\/\d(?:\.\d)?\s+|status(?:\s+code)?:?\s*)(40[37])\b|\b(403) Forbidden\b|\b(407) Proxy Authentication Required\b/i;
const urlHost = (u) => { try { return new URL(String(u).trim()).host || null; } catch (e) { return null; } };
function registryHost(env) {
  const r = env.npm_config_registry || env.NPM_CONFIG_REGISTRY;
  if (r) return urlHost(r);
  const q = spawnSync(WIN ? 'npm.cmd' : 'npm', ['config', 'get', 'registry'], { encoding: 'utf8', shell: WIN, env, timeout: 15000 });
  return (q.status === 0 && urlHost(q.stdout)) || null;
}
function netzFehler(text, env = process.env) {
  const t = String(text || '');
  const c = NETZ_CODE.exec(t);
  const h = c ? null : NETZ_HTTP.exec(t);
  if (!c && !h) return null;
  const code = c ? c[1] : 'HTTP ' + (h[1] || h[2] || h[3]);
  const nach = [...t.matchAll(/\b(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT)[ \t]+\[?([A-Za-z0-9][A-Za-z0-9.:-]*[A-Za-z0-9])\]?/g)]
    .map((m) => m[1]).find((x) => /[.:]/.test(x));
  const url = /\bhttps?:\/\/[^\s'"<>()]+/.exec(t);
  const host = nach || (url && urlHost(url[0])) || registryHost(env) || 'registry.npmjs.org';
  return { code, host };
}

// netz = true (npm, npx): Netzfehler werden als solche benannt.
function ausfuehren(befehl, args, cwd, beschreibung, netz = false) {
  // Windows: npm/npx sind .cmd-Dateien; Node verweigert .cmd ohne Shell (EINVAL).
  // Argumente bleiben ohne Leerzeichen (relative Pfade, cwd gesetzt), damit die Shell nichts zerlegt.
  const shell = WIN && /\.cmd$/.test(befehl);
  const opt = { cwd, encoding: 'utf8', shell, env: process.env, maxBuffer: 64 * 1024 * 1024 };
  const r = shell ? spawnSync([befehl, ...args].join(' '), opt) : spawnSync(befehl, args, opt);
  if (r.error || r.status !== 0) {
    const roh = (r.stderr || '') + (r.stdout || '');
    const rest = roh.trim().split('\n').slice(-15).join('\n');
    const b = beschreibung || [befehl, ...args].join(' ');
    const n = netz ? netzFehler(roh + (r.error ? '\n' + r.error.message : '')) : null;
    if (n) fehler(T.netz(n.host, n.code, b) + (rest ? '\n' + rest : ''));
    fehler(T.befehl(b) + (r.error ? '\n' + r.error.message : '') + (rest ? '\n' + rest : ''));
  }
  return r;
}
const npm = (args, cwd) => ausfuehren(WIN ? 'npm.cmd' : 'npm', args, cwd, 'npm ' + args.join(' '), true);
// Testhaken: BUILD_BUNDLE_MCPB=<skript.js> ersetzt `npx @anthropic-ai/mcpb` (nur für die Tests des Pakets).
function mcpb(args, cwd) {
  if (process.env.BUILD_BUNDLE_MCPB) return ausfuehren(process.execPath, [process.env.BUILD_BUNDLE_MCPB, ...args], cwd, 'mcpb ' + args.join(' '), true);
  return ausfuehren(WIN ? 'npx.cmd' : 'npx', ['--yes', MCPB, ...args], cwd, 'npx ' + MCPB + ' ' + args.join(' '), true);
}

// ---------------------------------------------------------------- Dateien

function kopiere(von, nach, filter = () => true) {
  fs.mkdirSync(nach, { recursive: true });
  for (const e of fs.readdirSync(von, { withFileTypes: true })) {
    if (!filter(e.name)) continue;
    const a = path.join(von, e.name); const b = path.join(nach, e.name);
    if (e.isDirectory()) kopiere(a, b);
    else if (e.isFile()) fs.copyFileSync(a, b);
  }
}

// ---------------------------------------------------------------- Smoke-Test

const SMOKE_EINGABE = [
  { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'build', version: '0' } } },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 1, method: 'tools/list' },
].map((m) => JSON.stringify(m)).join('\n') + '\n';

// Antwortzeilen auswerten: id 0 mit result, id 1 mit result.tools (≥ 1). Liefert die Namen der Tools.
function smokeTools(stdout) {
  const antworten = {};
  for (const z of String(stdout || '').split('\n')) {
    if (!z.trim().startsWith('{')) continue;
    try { const j = JSON.parse(z); if (j.id === 0 || j.id === 1) antworten[j.id] = j; } catch (e) { /* keine JSON-Zeile */ }
  }
  if (!antworten[0] || !antworten[0].result) fehler(T.init + '\n' + String(stdout || '').slice(0, 2000));
  const tools = antworten[1] && antworten[1].result && Array.isArray(antworten[1].result.tools) ? antworten[1].result.tools : [];
  if (tools.length < 1) fehler(T.tools + '\n' + String(stdout || '').slice(0, 2000));
  return tools.map((t) => String((t && t.name) || '?'));
}
const smokeAuswerten = (stdout) => smokeTools(stdout).length;

// Startet den Server, schickt initialize + tools/list; liefert die Tool-Namen.
function smokeLauf(ordner, einstieg, frist = FRIST_MS) {
  const r = spawnSync(process.execPath, [path.join(ordner, ...einstieg.split('/'))], {
    cwd: ordner, input: SMOKE_EINGABE, encoding: 'utf8', timeout: frist, killSignal: 'SIGKILL', env: process.env,
  });
  if (r.error && r.error.code === 'ETIMEDOUT' && !/"id":1/.test(r.stdout || '')) fehler(T.frist);
  return smokeTools(r.stdout);
}
const smokeTest = (ordner, einstieg, frist = FRIST_MS) => smokeLauf(ordner, einstieg, frist).length;

// ---------------------------------------------------------------- Register

// Werkbank-Wurzel: zwei Ebenen über dem Konnektoren-Ordner (<wurzel>/Werkbank/Konnektoren/bin).
const WURZEL = path.resolve(__dirname, '..', '..', '..');
const registerPfad = () => (EN ? path.join(WURZEL, 'Workbench', 'Roles', 'BridgeBuilder', 'connections.md')
  : path.join(WURZEL, 'Werkbank', 'Rollen', 'Brueckenbauer', 'anbindungen.md'));
const MARKER = { de: ['<!-- REGISTER:ANFANG -->', '<!-- REGISTER:ENDE -->'], en: ['<!-- REGISTER:START -->', '<!-- REGISTER:END -->'] };
const ENDMARKE = /^(?:<!-- )?(?:# )?===== HOLDERBAUM[- ]WERKSTATT · (?:DATEI VOLLSTÄNDIG GELADEN|FILE FULLY LOADED) =====(?: -->)?$/;
const zelle = (s) => {
  const x = String(s == null ? '' : s).replace(/\s*\r?\n\s*/g, ' ').replace(/\|/g, '\\|').trim();
  return x || '—';
};
// e: { name, zweck, version, tools: [Namen], gebaut, status }
const registerZeile = (e) => '| ' + [e.name, e.zweck, e.version, (e.tools || []).join(', '), e.gebaut, e.status].map(zelle).join(' | ') + ' |';
const zeilenName = (z) => z.trim().slice(1).split(/(?<!\\)\|/)[0].trim();

// Neuer Text des Registers. ersetzen = true (--register): alle Zeilen neu; sonst nur die Zeilen der
// übergebenen Konnektoren. Text außerhalb der Marker bleibt byte-genau; ohne Marker (Register v1.x) kommt der
// Abschnitt ans Ende, vor die Endmarke. Neue Zeilen im Zeilenende der Datei (CRLF bleibt CRLF).
function registerText(text, eintraege, ersetzen) {
  const t = String(text || '');
  const nl = zeilenende(t);
  const m = [MARKER.de, MARKER.en].find(([a, b]) => t.includes(a) && t.indexOf(b, t.indexOf(a)) > 0) || null;
  const zeilen = new Map();
  if (m && !ersetzen) {
    const innen = t.slice(t.indexOf(m[0]) + m[0].length, t.indexOf(m[1], t.indexOf(m[0])));
    for (const z of innen.split(/\r?\n/)) {
      if (!/^\|/.test(z.trim()) || /^\|[\s|:-]*$/.test(z.trim())) continue;
      const n = zeilenName(z);
      if (n && n !== 'Konnektor' && n !== 'Connector') zeilen.set(n, z.trim()); // Kopfzeile DE/EN
    }
  }
  for (const e of eintraege) zeilen.set(e.name, registerZeile(e));
  const [anfang, ende] = m || MARKER[EN ? 'en' : 'de'];
  const tabelle = ['| ' + T.kopf.join(' | ') + ' |', '|' + T.kopf.map(() => '---').join('|') + '|',
    ...[...zeilen.keys()].sort((x, y) => x.localeCompare(y)).map((k) => zeilen.get(k))];
  const block = [anfang, ...tabelle, ende].join(nl);
  if (m) {
    const i = t.indexOf(m[0]);
    return t.slice(0, i) + block + t.slice(t.indexOf(m[1], i) + m[1].length);
  }
  if (!t.trim()) return [T.ueberschrift, '', T.satz, '', block, ''].join(nl);
  // Ohne Marker: Text bis vor die Endmarke (letzte Zeile) bleibt byte-genau.
  const s = t.replace(/\s+$/, '');
  const letzte = s.slice(s.search(/[^\r\n]*$/));
  const endmarke = ENDMARKE.test(letzte.trim());
  const kopf = endmarke ? s.slice(0, s.length - letzte.length).replace(/\r?\n$/, '') : s;
  return (kopf ? kopf + nl : '') + ['', T.abschnitt, '', T.satz, '', block, ...(endmarke ? [letzte] : []), ''].join(nl);
}

// Schreibt das Register; fehlt der Rollen-Ordner, bleibt alles, wie es ist (Rückgabe null).
function registerAktualisieren(eintraege, ersetzen) {
  const p = registerPfad();
  if (!fs.existsSync(path.dirname(p))) return null;
  const alt = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  const neu = registerText(alt, eintraege, ersetzen);
  if (neu !== alt) fs.writeFileSync(p, neu);
  return p;
}

// Text der Auslieferungs-Logs eines Konnektors (EN: deliveries.log und auslieferungen.log aus v1.x).
const logText = (konn) => logPfade(konn).filter((p) => fs.existsSync(p)).map((p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')).join('\n');

// Zeitstempel der Version aus dem Log (letzte passende Zeile), sonst null.
function gebautLaut(konn, version) {
  const re = new RegExp('^(\\S+ \\S+) v' + escape(version) + '(\\s|$)');
  const treffer = logText(konn).split('\n').map((z) => re.exec(z)).filter(Boolean);
  return treffer.length ? treffer[treffer.length - 1][1] : null;
}

// --register: alle Deliverables entpacken und prüfen (tools/list), Markerbereich vollständig neu.
function registerNeu(a) {
  const konnektoren = path.resolve(__dirname, '..');
  const ziel = path.resolve(a.deliverables || process.env.DELIVERABLES || path.join(konnektoren, 'Deliverables'));
  const quellen = fs.readdirSync(konnektoren, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !/^[_.]/.test(e.name) && fs.existsSync(path.join(konnektoren, e.name, 'manifest.json')))
    .map((e) => e.name);
  const dateien = fs.existsSync(ziel) ? fs.readdirSync(ziel).filter((f) => f.endsWith('.mcpb')).map((f) => f.slice(0, -5)) : [];
  if (!fs.existsSync(path.dirname(registerPfad()))) fehler(T.registerFehlt(path.dirname(registerPfad())));
  const eintraege = [];
  const bau = fs.mkdtempSync(path.join(os.tmpdir(), 'konnektor-bau-'));
  try {
    for (const name of [...new Set([...quellen, ...dateien])].sort((x, y) => x.localeCompare(y))) {
      const q = quellen.includes(name) ? liesJson(path.join(konnektoren, name, 'manifest.json')) : null;
      const e = { name, zweck: q && q.description, version: q && q.version, tools: [], gebaut: null, status: T.keinDeliverable };
      if (dateien.includes(name)) {
        const datei = path.join(ziel, name + '.mcpb');
        e.gebaut = zeitstempel(a.zone, fs.statSync(datei).mtime);
        try {
          // Kopie ohne Leerzeichen im Pfad (Windows-Shell, siehe ausfuehren).
          fs.copyFileSync(datei, path.join(bau, name + '.mcpb'));
          mcpb(['unpack', name + '.mcpb', name], bau);
          const b = liesJson(path.join(bau, name, 'manifest.json'));
          e.version = b.version;
          if (!e.zweck) e.zweck = b.description;
          e.gebaut = gebautLaut(path.join(konnektoren, name), b.version) || e.gebaut;
          e.tools = smokeLauf(path.join(bau, name), (b.server && b.server.entry_point) || fehler(T.einstieg));
          e.status = q && q.version !== b.version ? T.abweichung(q.version, b.version) : '✓';
        } catch (x) {
          if (!(x instanceof Abbruch)) throw x;
          e.status = T.testRot;
        }
      }
      eintraege.push(e);
    }
  } finally {
    fs.rmSync(bau, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); // Windows: EBUSY kurz nach Prozessende
  }
  const p = registerAktualisieren(eintraege, true);
  process.stdout.write('✓ ' + T.registerFertig(eintraege.length, eintraege.filter((e) => e.status !== '✓').length, p) + '\n');
  return { register: p, eintraege };
}

// ---------------------------------------------------------------- Bauen

function bauen(a) {
  const konn = konnektorOrdner(a.name);
  const mf = path.join(konn, 'manifest.json');
  const pj = path.join(konn, 'package.json');
  if (!fs.existsSync(mf)) fehler(T.keinManifest + konn);
  if (!fs.existsSync(pj)) fehler(T.keinPackage + konn);
  const manifest = liesJson(mf);
  const pkg = liesJson(pj);
  const name = manifest.name;
  const ordnerName = path.basename(konn);
  if (name !== ordnerName) fehler(T.name(ordnerName, name));
  if (!/^werkbank-/.test(name)) fehler(T.praefix(name));
  if (manifest.display_name && manifest.display_name !== name) fehler(T.anzeige(manifest.display_name, name));
  const deps = Object.keys(pkg.dependencies || {}).length;
  if (deps && pkg.allowRuntimeDeps !== true) fehler(T.deps(deps));
  const alt = String(pkg.version || manifest.version || '0.0.0');
  const ziel = path.resolve(a.deliverables || process.env.DELIVERABLES || path.join(konn, '..', 'Deliverables'));
  // Erster Bau: noch nie ausgeliefert (kein Log-Eintrag, kein Deliverable) und kein Bump angegeben → Version bleibt.
  const erstbau = !a.bumpAngegeben && !logText(konn).trim() && !fs.existsSync(path.join(ziel, name + '.mcpb'));
  const neu = erstbau ? alt : neueVersion(alt, a.bump);
  const log = path.join(konn, LOG);
  const doppelt = versionVergeben(logText(konn), neu);
  if (doppelt && !a.force) fehler(T.vergeben(neu));
  const einstieg = manifest.server && manifest.server.entry_point;
  if (!einstieg) fehler(T.einstieg);

  const bau = fs.mkdtempSync(path.join(os.tmpdir(), 'konnektor-bau-'));
  try {
    // 1. Quelle in die Temp-Kopie spiegeln (ohne node_modules, dist, .git).
    const quelle = path.join(bau, name);
    kopiere(konn, quelle, (n) => !AUSGESCHLOSSEN.has(n) && !n.endsWith('.mcpb'));
    const stage = path.join(bau, 'stage');
    fs.mkdirSync(stage);
    let pkgdir = stage;
    if (fs.existsSync(path.join(quelle, 'tsconfig.json'))) {
      // 2a. TypeScript: Dev-Werkzeug in der Temp-Kopie installieren und kompilieren.
      process.stdout.write('→ npm install\n');
      npm(['install', '--ignore-scripts', '--no-audit', '--no-fund'], quelle);
      const tsc = path.join(quelle, 'node_modules', 'typescript', 'bin', 'tsc');
      if (!fs.existsSync(tsc)) fehler(T.tsc);
      process.stdout.write('→ tsc\n');
      ausfuehren(process.execPath, [tsc], quelle, 'tsc');
      kopiere(path.join(quelle, 'dist'), path.join(stage, 'dist'));
      patchVersion(path.join(stage, 'dist', 'index.js'), alt, neu);
    } else {
      // 2b. Reines JavaScript (*.mjs): Server liegt im Bundle unter server/.
      pkgdir = path.join(stage, 'server');
      fs.mkdirSync(path.join(pkgdir, 'tools'), { recursive: true });
      for (const f of fs.readdirSync(quelle)) if (f.endsWith('.mjs')) fs.copyFileSync(path.join(quelle, f), path.join(pkgdir, f));
      const tools = path.join(quelle, 'tools');
      if (fs.existsSync(tools)) for (const f of fs.readdirSync(tools)) if (f.endsWith('.mjs')) fs.copyFileSync(path.join(tools, f), path.join(pkgdir, 'tools', f));
      patchVersion(path.join(pkgdir, 'index.mjs'), alt, neu);
    }
    if (fs.existsSync(path.join(quelle, 'icon.png'))) fs.copyFileSync(path.join(quelle, 'icon.png'), path.join(stage, 'icon.png'));
    schreibJson(path.join(stage, 'manifest.json'), { ...manifest, version: neu });
    schreibJson(path.join(pkgdir, 'package.json'), {
      name: pkg.name, version: neu, description: pkg.description, type: pkg.type, main: pkg.main, dependencies: pkg.dependencies || {},
    });
    fs.writeFileSync(path.join(stage, '.mcpbignore'), ['*.ts', '*.map', '.DS_Store', '.git/'].join('\n') + '\n');
    if (deps) {
      process.stdout.write('→ npm install --omit=dev (allowRuntimeDeps)\n');
      npm(['install', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], pkgdir);
    }

    // 3. Packen, entpacken, Smoke-Test des entpackten Bundles.
    process.stdout.write('→ mcpb pack\n');
    const datei = name + '.mcpb';
    mcpb(['pack', 'stage', datei], bau);
    if (!fs.existsSync(path.join(bau, datei))) fehler(T.befehl('mcpb pack'));
    mcpb(['unpack', datei, 'entpackt'], bau);
    process.stdout.write('→ ' + T.smoke + '\n');
    const namen = smokeLauf(path.join(bau, 'entpackt'), einstieg);
    const tools = namen.length;

    // 4. Erst jetzt: Versionen, Deliverable, Log.
    for (const p of [pj, mf]) { const j = liesJson(p); j.version = neu; schreibJson(p, j); }
    patchVersion(path.join(konn, 'src', 'index.ts'), alt, neu);
    patchVersion(path.join(konn, 'index.mjs'), alt, neu);
    fs.mkdirSync(ziel, { recursive: true });
    fs.copyFileSync(path.join(bau, datei), path.join(ziel, datei));
    const jetzt = new Date();
    const logAlt = path.join(konn, LOG_ALT);
    if (log !== logAlt && !fs.existsSync(log) && fs.existsSync(logAlt)) fs.renameSync(logAlt, log); // EN v1.x → deliveries.log
    logAnhaengen(log, logZeile(a.zone, neu, jetzt));
    process.stdout.write('✓ ' + (erstbau ? T.fertigErst(name, neu, tools, path.join(ziel, datei)) : T.fertig(name, alt, neu, tools, path.join(ziel, datei))) + '\n');
    if (doppelt) process.stdout.write('⚠ ' + T.forceWarnung(neu) + '\n');
    // 5. Register: Zeile dieses Konnektors. Ein Fehler hier macht den Bau nicht ungültig.
    let register = null;
    try {
      register = registerAktualisieren([{ name, zweck: manifest.description, version: neu, tools: namen, gebaut: zeitstempel(a.zone, jetzt), status: '✓' }], false);
      process.stdout.write(register ? '✓ ' + T.register(register) + '\n' : '⚠ ' + T.registerFehlt(path.dirname(registerPfad())) + '\n');
    } catch (e) {
      process.stderr.write('⚠ ' + T.registerFehler(registerPfad(), e.message) + '\n');
    }
    return { name, alt, neu, tools, deliverable: path.join(ziel, datei), register };
  } finally {
    fs.rmSync(bau, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); // Windows: EBUSY kurz nach Prozessende
  }
}

function main(argv = process.argv.slice(2)) {
  try {
    const a = argumente(argv);
    if (a.register) registerNeu(a); else bauen(a);
    return 0;
  } catch (e) {
    process.stderr.write('✗ ' + (e instanceof Abbruch ? e.message : (e && e.stack) || String(e)) + '\n');
    return 1;
  }
}

module.exports = { argumente, neueVersion, versionVergeben, zeitstempel, logZeile, smokeAuswerten, smokeTools, smokeTest, patchVersion,
  konnektorOrdner, netzFehler, registerText, registerZeile, bauen, registerNeu, main, Abbruch };
if (require.main === module) process.exitCode = main();
