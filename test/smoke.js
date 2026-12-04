'use strict';
// Einrichtung in leeren Ordnern (de, en), Schutz vor Doppel-Einrichtung, pruefen.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const bin = path.join(__dirname, '..', 'bin', 'holderbaum-werkbank.js');
const HOME_LEER = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-home-')); // Suche findet nie echte Werkbänke
const run = (args, cwd) => spawnSync('node', [bin, ...args], { cwd, encoding: 'utf8', env: { ...process.env, HOME: HOME_LEER, USERPROFILE: HOME_LEER } });

for (const [sprache, args, kontext, pfade] of [
  ['de', [], 'KONTEXT.md', ['Werkbank/Regeln/werkbank.md', 'Werkbank/Rollen/Sparringpartner/SYSTEM.md',
    'Werkbank/Workflows/FORMAT.md', 'Werkbank/Workflows/werkbank-update.md', 'Quellen/unterlagen', 'Projekte', 'Werkbank/protokolle']],
  ['en', ['--en'], 'CONTEXT.md', ['Workbench/Rules/workbench.md', 'Workbench/Roles/SparringPartner/SYSTEM.md',
    'Workbench/Workflows/FORMAT.md', 'Workbench/Workflows/workbench-update.md', 'Sources/documents', 'Projects', 'Workbench/logs']],
]) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-smoke-'));
  const r = run(args, tmp);
  assert.strictEqual(r.status, 0, sprache + ': ' + r.stderr);
  for (const p of pfade) assert.ok(fs.existsSync(path.join(tmp, p)), sprache + ': ' + p + ' fehlt');
  assert.ok(!fs.existsSync(path.join(tmp, kontext)), sprache + ': ' + kontext + ' legt das Paket nicht an');
  assert.match(fs.readFileSync(path.join(tmp, sprache === 'en' ? 'Workbench/version.txt' : 'Werkbank/version.txt'), 'utf8'),
    /^holderbaum-werkbank \S+\n$/, sprache + ': version.txt fehlt');
  // Lauf-Ordner liegt außerhalb der Werkbank
  const setup = r.stdout.match(/(\S+[\\/]SETUP\.md)/)[1];
  assert.ok(!setup.startsWith(tmp), sprache + ': SETUP.md liegt in der Werkbank');
  assert.ok(fs.existsSync(setup) && fs.existsSync(path.join(path.dirname(setup), sprache === 'en' ? 'context-template.md' : 'kontext-vorlage.md')));
  assert.deepStrictEqual(fs.readdirSync(path.join(tmp, sprache === 'en' ? 'Workbench/logs' : 'Werkbank/protokolle')), []);
  // Kein holderbaum.io in der Werkbank
  const ueberall = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? ueberall(path.join(d, e.name)) : [path.join(d, e.name)]);
  assert.ok(!ueberall(tmp).some((f) => /holderbaum\.io/.test(fs.readFileSync(f, 'utf8'))), sprache + ': holderbaum.io in der Werkbank');
  // pruefen grün, nach Beschädigung rot
  assert.strictEqual(run(['pruefen'], tmp).status, 0, sprache + ': pruefen');
  // Kontext-Budget: zu große KONTEXT.md wird gemeldet, ist aber kein Fehler
  fs.writeFileSync(path.join(tmp, kontext), '# K\n' + 'x'.repeat(10500));
  const b = run(['pruefen'], tmp);
  assert.strictEqual(b.status, 0);
  assert.match(b.stdout, new RegExp(kontext.replace('.', '\\.') + ': 1050\\d / 10000'), sprache + ': Budget ' + b.stdout);
  fs.unlinkSync(path.join(tmp, kontext));
  const regel = path.join(tmp, pfade[0]);
  fs.writeFileSync(regel, fs.readFileSync(regel, 'utf8').split('\n').slice(0, 20).join('\n'));
  assert.notStrictEqual(run(['pruefen'], tmp).status, 0, sprache + ': pruefen erkennt Kürzung nicht');
  // Zweite Einrichtung in einer bestehenden Werkbank wird abgelehnt
  fs.writeFileSync(path.join(tmp, kontext), '# eigene\n');
  const r2 = run(args, tmp);
  assert.notStrictEqual(r2.status, 0);
  assert.match(r2.stderr, /update/);
  assert.match(r2.stderr, /nicht auf dem Stand|not on the level/, sprache + ': Abbruch nennt den Stand nicht (C13)');
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Zwei Einrichtungen in derselben Sekunde bekommen getrennte Lauf-Ordner
{
  const a = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-smoke-a-'));
  const b = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-smoke-b-'));
  const pa = run([], a).stdout.match(/(\S+[\\/]SETUP\.md)/)[1];
  const pb = run([], b).stdout.match(/(\S+[\\/]SETUP\.md)/)[1];
  assert.notStrictEqual(pa, pb);
}

assert.strictEqual(run(['--version']).stdout.trim(), require('../package.json').version);
assert.match(run(['--help']).stdout, /update --pruefen/);
assert.match(run(['--help']).stdout, /rolle <name>/);
// Hilfe englisch mit --en oder in einer englischen Werkbank (aktueller bzw. --dir-Ordner), sonst deutsch
{
  const leer = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-hilfe-'));
  const de = run(['--help'], leer).stdout;
  assert.match(de, /rolle <name>/);
  assert.match(de, /einrichten/);
  assert.match(de, /rolle brueckenbauer/);
  const ohneDeutsch = (t, wo) => {
    assert.match(t, /role bridge-builder/, wo);
    assert.match(t, /update --check/, wo);
    for (const w of [/\brolle\b/, /pruefen/, /rueckgaengig/, /einrichten/, /aktualisieren/, /brueckenbauer/, /Zusatzrolle/, /Optionen/, /Ordner/, /Quelle/]) {
      assert.doesNotMatch(t, w, wo + ': deutscher Text ' + w);
    }
  };
  ohneDeutsch(run(['--help', '--en'], leer).stdout, '--help --en');
  const en = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-hilfe-en-'));
  fs.mkdirSync(path.join(en, 'Workbench'));
  ohneDeutsch(run(['--help'], en).stdout, '--help in englischer Werkbank');
  ohneDeutsch(run(['--help', '--dir', en], leer).stdout, '--help --dir englische Werkbank');
  assert.strictEqual(run(['--help'], leer).stdout, de);
  fs.rmSync(leer, { recursive: true, force: true });
  fs.rmSync(en, { recursive: true, force: true });
}

// ---------------------------------------------------------------- Zusatzrolle Brückenbauer (DE) / Bridge Builder (EN)
const INHALT = path.join(__dirname, '..', 'werkbank');
const VERSION = 'v' + require('../package.json').version.split('.').slice(0, 2).join('.');
const lies = (p) => fs.readFileSync(p, 'utf8');
function alle(dir, rel = '') {
  if (!fs.existsSync(path.join(dir, rel))) return [];
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) out.push(...alle(dir, r)); else out.push(r);
  }
  return out.sort();
}
const ZUSATZ = {
  de: { quelle: 'de/zusatz/brueckenbauer', anleitung: 'de/zusatz/brueckenbauer.md', titel: 'Brückenbauer', kennung: 'brueckenbauer',
    rolle: 'Werkbank/Rollen/Brueckenbauer', konn: 'Werkbank/Konnektoren', vorlage: 'Werkbank/Konnektoren/_vorlage',
    dateien: ['SYSTEM.md', 'bau-anleitung.md', 'umgebungen.md', 'schluessel.md', 'anbindungen.md'],
    kontext: 'KONTEXT.md', paket: 'Werkbank/version.txt', befehl: ['rolle', 'brueckenbauer'], args: [], marker: '===== HOLDERBAUM-WERKSTATT · DATEI VOLLSTÄNDIG GELADEN =====' },
  en: { quelle: 'en/zusatz/bridge-builder', anleitung: 'en/zusatz/bridge-builder.md', titel: 'Bridge Builder', kennung: 'bridge-builder',
    rolle: 'Workbench/Roles/BridgeBuilder', konn: 'Workbench/Connectors', vorlage: 'Workbench/Connectors/_template',
    dateien: ['SYSTEM.md', 'build-guide.md', 'environments.md', 'key.md', 'connections.md'],
    kontext: 'CONTEXT.md', paket: 'Workbench/version.txt', befehl: ['role', 'bridge-builder'], args: ['--en'], marker: '===== HOLDERBAUM WERKSTATT · FILE FULLY LOADED =====' },
};
const VORLAGE_DATEIEN = ['package.json', 'tsconfig.json', 'manifest.json', '.mcpbignore', 'src/config.ts', 'src/mcp.ts', 'src/index.ts', 'src/tools/.gitkeep'];

for (const [sprache, z] of Object.entries(ZUSATZ)) {
  const t = (m) => 'Zusatz ' + sprache + ': ' + m;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-zusatz-' + sprache + '-'));
  assert.strictEqual(run(z.args, tmp).status, 0, t('Einrichten'));
  // Einrichten legt keine Zusatzrolle und keinen Konnektoren-Ordner an
  assert.ok(!fs.existsSync(path.join(tmp, z.rolle)) && !fs.existsSync(path.join(tmp, z.konn)), t('Einrichten legt Zusatzrolle an'));
  // Ohne KONTEXT.md ist es keine Werkbank
  const ohne = run(z.befehl, tmp);
  assert.notStrictEqual(ohne.status, 0, t('ohne KONTEXT.md'));
  assert.match(ohne.stderr, /Keine Werkbank|No workbench/, t(ohne.stderr));
  const kontext = path.join(tmp, z.kontext);
  fs.writeFileSync(kontext, '# Werkbank\n\n## Rollen\n\n| Rolle | Trigger | Laden |\n|---|---|---|\n| Sparringpartner | — | x |\n');
  const kVorher = lies(kontext);

  // Anlegen
  const r = run(z.befehl, tmp);
  assert.strictEqual(r.status, 0, t(r.stderr));
  for (const f of z.dateien) assert.ok(fs.existsSync(path.join(tmp, z.rolle, f)), t(f + ' fehlt'));
  assert.ok(fs.existsSync(path.join(tmp, z.konn, 'bin', 'build-bundle.js')), t('build-bundle.js fehlt'));
  for (const f of VORLAGE_DATEIEN) assert.ok(fs.existsSync(path.join(tmp, z.vorlage, f)), t(z.vorlage + '/' + f + ' fehlt'));
  assert.strictEqual(JSON.parse(lies(path.join(tmp, z.vorlage, 'package.json'))).scripts.bundle, 'node ../bin/build-bundle.js', t('scripts.bundle'));
  assert.strictEqual(lies(kontext), kVorher, t('KONTEXT verändert (E1 A)'));
  assert.match(r.stdout, /NÄCHSTER SCHRITT FÜR DEN AGENTEN|NEXT STEP FOR THE AGENT/, t('Anleitung fehlt'));
  const zeile = r.stdout.split('\n').find((l) => l.startsWith('| ' + z.titel + ' |'));
  assert.ok(zeile && zeile.endsWith('[[' + z.rolle + '/SYSTEM.md]] |'), t('Index-Zeile fehlt: ' + r.stdout));
  assert.ok(!/\(v1\)/.test(zeile), t('Index-Zeile mit (v1)'));
  const pr = run(['pruefen'], tmp);
  assert.strictEqual(pr.status, 0, t('pruefen: ' + pr.stderr));
  assert.match(pr.stdout, new RegExp(z.titel + ': (vorhanden|present)'), t(pr.stdout));
  assert.doesNotMatch(pr.stdout, /SYSTEM\.md: \d+ \/ 12000/, t('Rolle im Budget'));
  // Beschädigung erkennt pruefen (Markdown per Versionszeile, Code per Prüfsumme)
  const bauskript = path.join(tmp, z.konn, 'bin', 'build-bundle.js');
  const bauskriptAlt = lies(bauskript);
  fs.appendFileSync(bauskript, '// x\n');
  assert.notStrictEqual(run(['pruefen'], tmp).status, 0, t('pruefen erkennt veränderte Bauwerkzeuge nicht'));
  fs.writeFileSync(bauskript, bauskriptAlt);

  // Zweiter Aufruf: Abbruch mit Hinweis auf update, nichts geschrieben (E3)
  const liste = alle(tmp);
  const r2 = run(z.befehl, tmp);
  assert.notStrictEqual(r2.status, 0, t('zweiter Aufruf'));
  assert.match(r2.stderr, /update/, t(r2.stderr));
  assert.match(r2.stderr, /nichts zu tun|nothing to do/, t('Rolle da, Werkbank aktuell (C13): ' + r2.stderr));
  assert.deepStrictEqual(alle(tmp), liste, t('zweiter Aufruf hat geschrieben'));
  // Update in einer Werkbank mit aktueller Rolle: nichts zu tun
  const aktuell = run(['update'], tmp);
  assert.match(aktuell.stdout, /Auf dem aktuellen Stand|Up to date/, t('Update nach rolle'));
  assert.match(aktuell.stdout, /nichts zu tun|nothing to do/, t('aktuell (C13): ' + aktuell.stdout));
  assert.match(run(['update', sprache === 'en' ? '--check' : '--pruefen'], tmp).stdout, /nichts zu tun|nothing to do/, t('--pruefen aktuell (C13)'));
  // Einrichten in einer aktuellen Werkbank: Abbruch nennt den Stand (C13)
  const doppelt = run(z.args, tmp);
  assert.notStrictEqual(doppelt.status, 0, t('Einrichten in Werkbank'));
  assert.match(doppelt.stderr, /nichts zu tun|nothing to do/, t(doppelt.stderr));
  assert.deepStrictEqual(alle(tmp), liste, t('Einrichten in Werkbank hat geschrieben'));

  // Ohne Namen, unbekannter Name: Liste, Exit ≠ 0
  for (const args of [[z.befehl[0]], [z.befehl[0], 'gibtsnicht']]) {
    const l = run(args, tmp);
    assert.notStrictEqual(l.status, 0, t(args.join(' ')));
    assert.match(l.stderr, /brueckenbauer[\s\S]*bridge-builder/, t('Liste: ' + l.stderr));
  }

  // Werkbank mit älterer Paketversion: zuerst updaten (E2)
  const alt = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-zusatz-alt-'));
  assert.strictEqual(run(z.args, alt).status, 0);
  fs.writeFileSync(path.join(alt, z.kontext), kVorher);
  fs.writeFileSync(path.join(alt, z.paket), 'holderbaum-werkbank 5.0.3\n');
  const e2 = run(z.befehl, alt);
  assert.notStrictEqual(e2.status, 0, t('E2'));
  assert.match(e2.stderr, /Zuerst die Werkbank updaten|Update the workbench first/, t(e2.stderr));
  assert.match(e2.stderr, /vorher den Nutzer fragen|ask the user first/, t('E2: Freigabe (C13) ' + e2.stderr));
  assert.ok(!fs.existsSync(path.join(alt, z.rolle)), t('E2 hat geschrieben'));
  // Register mit Nutzereinträgen bleibt byteweise gleich (Rollen-Ordner existiert → Abbruch, E3)
  fs.writeFileSync(path.join(alt, z.paket), 'holderbaum-werkbank ' + require('../package.json').version + '\n');
  fs.mkdirSync(path.join(alt, z.rolle), { recursive: true });
  const register = path.join(alt, z.rolle, z.dateien[4]);
  fs.writeFileSync(register, '# Eigenes Register\n\n| Programm |\n|---|\n| Trello |\n');
  const rd = run(z.befehl, alt);
  assert.notStrictEqual(rd.status, 0, t('Register: Abbruch erwartet'));
  assert.match(rd.stderr, /nicht auf dem Stand|not on the level/, t('Rolle da, Werkbank nicht aktuell (C13): ' + rd.stderr));
  assert.strictEqual(lies(register), '# Eigenes Register\n\n| Programm |\n|---|\n| Trello |\n', t('Register verändert'));
  // Kein Schreibrecht (nicht als root, nicht unter Windows)
  if (process.platform !== 'win32' && !(process.getuid && process.getuid() === 0)) {
    const ro = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-zusatz-ro-'));
    assert.strictEqual(run(z.args, ro).status, 0);
    fs.writeFileSync(path.join(ro, z.kontext), kVorher);
    fs.chmodSync(ro, 0o555);
    const w = run(z.befehl, ro);
    fs.chmodSync(ro, 0o755);
    assert.notStrictEqual(w.status, 0, t('ohne Schreibrecht'));
    assert.match(w.stderr, /Schreibrecht/, t(w.stderr));
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(alt, { recursive: true, force: true });

  // Paketquelle: Versionszeilen, Marker, Budget, Stimme, kein holderbaum.io
  const q = path.join(INHALT, z.quelle);
  for (const rel of alle(q).filter((r) => r.startsWith(z.rolle + '/') && r.endsWith('.md'))) {
    const text = lies(path.join(q, rel)).replace(/\r\n/g, '\n').trimEnd();
    const name = path.basename(rel, '.md').toLowerCase();
    assert.ok(text.split('\n')[0].includes('HOLDERBAUM-WERKSTATT · ' + z.kennung + '-') && text.split('\n')[0].includes('· ' + VERSION + ' -->'),
      t(rel + ': Versionszeile (' + name + ')'));
    assert.strictEqual(text.split('\n').pop(), z.marker, t(rel + ': Abschlussmarker'));
  }
  // Budget in Zeichen des Inhalts: Ein CRLF-Checkout (Windows) zählt sonst jedes Zeilenende doppelt.
  const system = lies(path.join(q, z.rolle, 'SYSTEM.md')).replace(/\r\n/g, '\n');
  assert.ok([...system].length < 12000, t('SYSTEM.md hat ' + [...system].length + ' Zeichen (< 12000)'));
  // Ich-Form, „wir“ und Beziehungsgesten: Zitate („…“, "…") und Code ausgenommen
  const ICH = sprache === 'de' ? /\b(ich|mich|mir|mein|meine|meinen|meinem|meiner|wir|uns|unser|unsere|unseren)\b/i : /\b(I|me|my|we|us|our)\b/;
  for (const rel of alle(q).filter((r) => r.startsWith(z.rolle + '/') && r.endsWith('.md'))) {
    lies(path.join(q, rel)).split('\n').forEach((zeile, i) => {
      const ohneZitat = zeile.replace(/`[^`]*`/g, '').replace(/„[^“"]*[“"]/g, '').replace(/"[^"]*"/g, '').replace(/'[^']*'/g, '');
      assert.ok(!ICH.test(ohneZitat), t(rel + ':' + (i + 1) + ' Ich-/Wir-Form: ' + zeile));
      if (/\bwarm/i.test(zeile)) assert.match(zeile, /nicht|kein|verboten|never|not|no\b/i, t(rel + ':' + (i + 1) + ' „warm“ außerhalb eines Verbots'));
    });
  }
  // Zitat-Erkennung der Prüfung selbst
  assert.ok(ICH.test(sprache === 'de' ? 'Dann baue ich das' : 'Then I build it'));
  for (const d of [q, path.join(INHALT, sprache, 'vorlage')]) {
    for (const rel of alle(d)) assert.ok(!/holderbaum\.io/.test(lies(path.join(d, rel))), t('holderbaum.io in ' + rel));
  }
  assert.ok(fs.existsSync(path.join(INHALT, z.anleitung)), t(z.anleitung + ' fehlt'));
}

// DE/EN im Gleichschritt: gleiche Dateien (Namen übersetzt), identisches Bauskript
{
  const NAMEN = { 'Werkbank/Rollen/Brueckenbauer/': 'Workbench/Roles/BridgeBuilder/', 'Werkbank/Konnektoren/_vorlage/': 'Workbench/Connectors/_template/',
    'Werkbank/Konnektoren/': 'Workbench/Connectors/', 'bau-anleitung.md': 'build-guide.md', 'umgebungen.md': 'environments.md',
    'schluessel.md': 'key.md', 'anbindungen.md': 'connections.md', 'KONTEXT.md': 'CONTEXT.md' };
  const de = alle(path.join(INHALT, ZUSATZ.de.quelle)).map((r) => Object.entries(NAMEN).reduce((x, [a, b]) => x.replace(a, b), r)).sort();
  const en = alle(path.join(INHALT, ZUSATZ.en.quelle));
  assert.deepStrictEqual(en, de, 'Zusatz: DE/EN-Dateilisten weichen ab');
  assert.strictEqual(lies(path.join(INHALT, ZUSATZ.de.quelle, 'Werkbank/Konnektoren/bin/build-bundle.js')),
    lies(path.join(INHALT, ZUSATZ.en.quelle, 'Workbench/Connectors/bin/build-bundle.js')), 'Zusatz: Bauskript DE ≠ EN');
}

// Werkbank-Suche ohne Treffer: Meldung nennt Cowork und Claude Code (DE und EN, E18)
{
  const leer = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-zusatz-leer-'));
  const k = run(['rolle', 'brueckenbauer'], leer);
  assert.notStrictEqual(k.status, 0);
  assert.match(k.stderr, /Keine Werkbank gefunden \/ no workbench found/, k.stderr);
  for (const s of [/Cowork: Ordner verbinden; Claude Code/, /Cowork: connect the folder; Claude Code/]) assert.match(k.stderr, s);
}
// Mehrere verbundene Werkbänke: Rückfrage, nichts ausgeführt, Exit ≠ 0 (C13)
{
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-mehrere-'));
  for (const n of ['A', 'B']) {
    fs.mkdirSync(path.join(home, 'mnt', n), { recursive: true });
    assert.strictEqual(run([], path.join(home, 'mnt', n)).status, 0);
    fs.writeFileSync(path.join(home, 'mnt', n, 'KONTEXT.md'), '# Werkbank ' + n + '\n');
  }
  const vorher = alle(home);
  const leer = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-mehrere-cwd-'));
  for (const args of [['rolle', 'brueckenbauer'], ['role', 'bridge-builder'], ['update'], ['pruefen']]) {
    const m = spawnSync('node', [bin, ...args], { cwd: leer, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
    assert.strictEqual(m.status, 1, 'Mehrere Werkbänke, ' + args.join(' ') + ': Exit ' + m.status);
    assert.match(m.stderr, /Mehrere Werkbänke verbunden/, m.stderr);
  }
  assert.deepStrictEqual(alle(home), vorher, 'Mehrere Werkbänke: geschrieben');
  fs.rmSync(home, { recursive: true, force: true });
  fs.rmSync(leer, { recursive: true, force: true });
}

// Kanal: Eine Vorabfassung (Version mit Bindestrich) nennt in keiner Meldung @latest, ein Release nie @next (C17)
{
  const falsch = require('../package.json').version.includes('-') ? 'holderbaum-werkbank@latest' : 'holderbaum-werkbank@next';
  const leer = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-kanal-'));
  const de = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-kanal-de-'));
  const en = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-kanal-en-'));
  assert.strictEqual(run([], de).status, 0);
  assert.strictEqual(run(['--en'], en).status, 0);
  fs.writeFileSync(path.join(de, 'KONTEXT.md'), '# K\n');
  fs.writeFileSync(path.join(en, 'CONTEXT.md'), '# C\n');
  // älterer Paketvermerk: update --pruefen zeigt den Befund mit Aufruf zum Einspielen
  fs.writeFileSync(path.join(de, 'Werkbank/version.txt'), 'holderbaum-werkbank 5.0.3\n');
  fs.writeFileSync(path.join(en, 'Workbench/version.txt'), 'holderbaum-werkbank 5.0.3\n');
  const faelle = [[['--help'], leer], [['--help', '--en'], leer], [['update', '--pruefen'], de], [['update', '--check'], en],
    [[], de], [['--en'], en], [['rolle'], de], [['role', 'gibtsnicht'], en], [['gibtsnicht'], leer], [['update', '--dir', leer], leer],
    [['rolle', 'brueckenbauer', '--dir', leer], leer], [['rolle', 'brueckenbauer'], de], [['role', 'bridge-builder'], en]];
  for (const [args, cwd] of faelle) {
    const k = run(args, cwd);
    const t = k.stdout + k.stderr;
    assert.match(t, /holderbaum-werkbank@/, 'Kanal ' + args.join(' ') + ': kein Paketaufruf\n' + t);
    assert.ok(!t.includes(falsch), 'Kanal ' + args.join(' ') + ': ' + falsch + '\n' + t);
  }
  for (const d of [leer, de, en]) fs.rmSync(d, { recursive: true, force: true });
}
console.log('smoke: ok');
