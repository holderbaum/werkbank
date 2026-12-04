'use strict';
// Update gegen jede Referenz-Werkbank aus dem Feld (test/referenz/werkbaenke).
// Prüft: Version erkannt, Werkzeuge ersetzt und vollständig, alte Fassungen
// gesichert, Struktur umgezogen, Nutzerbestand erhalten, KONTEXT unangetastet
// (bis auf umgeschriebene Pfade), Anleitung vollständig, zweiter Lauf ändert nichts.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const bin = path.join(__dirname, '..', 'bin', 'holderbaum-werkbank.js');
const REF = path.join(__dirname, 'referenz', 'werkbaenke');
// HOME zeigt auf einen leeren Ordner: die Werkbank-Suche darf nie echte Werkbänke
// des Entwicklerrechners finden (und ein Update dort anstoßen).
const HOME_LEER = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-home-'));
const run = (args, cwd) => spawnSync('node', [bin, ...args], { cwd, encoding: 'utf8', env: { ...process.env, HOME: HOME_LEER, USERPROFILE: HOME_LEER } });
const ZIEL = 'v' + require('../package.json').version.split('.').slice(0, 2).join('.');

// v2.1 und v2.3 sind von ihrer Vorversion nicht zu unterscheiden: gleiche Werkzeug-Dateien,
// und ihre Bauanleitung schrieb die Vorversion in den Bootstrap-Block.
const ERWARTET = { 'v2.1': 'v2.0', 'v2.3': 'v2.2', gewachsen: 'v3.2' };

function kopie(von, nach) {
  fs.mkdirSync(nach, { recursive: true });
  for (const e of fs.readdirSync(von, { withFileTypes: true })) {
    const a = path.join(von, e.name); const b = path.join(nach, e.name);
    if (e.isDirectory()) kopie(a, b); else fs.copyFileSync(a, b);
  }
}
function alle(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) out.push(...alle(dir, r)); else out.push(r);
  }
  return out;
}

// Ab v5.0 je abgelöster Paket-Version eine Referenz aus dem Paket selbst (bauen.py paket <version>).
for (const r of ['de-v5.0', 'en-v5.0']) assert.ok(fs.existsSync(path.join(REF, r, '.referenz')), 'Referenz fehlt: ' + r);

let n = 0;
for (const name of fs.readdirSync(REF).sort()) {
  const [sprache, version] = name.split('-');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-update-' + name + '-'));
  kopie(path.join(REF, name), tmp);
  const vorher = Object.fromEntries(alle(tmp).map((r) => [r, fs.readFileSync(path.join(tmp, r), 'utf8')]));
  const kontextAlt = fs.existsSync(path.join(tmp, 'CONTEXT.md')) ? 'CONTEXT.md' : 'KONTEXT.md';
  const t = (m) => name + ': ' + m;

  // Prüfen ändert nichts und erkennt die Version
  const p = run(['update', '--pruefen'], tmp);
  assert.strictEqual(p.status, 0, t(p.stderr));
  assert.match(p.stdout, new RegExp('(Installierte Version|Installed version): ' + (ERWARTET[version] || version).replace('.', '\\.') + ' '), t(p.stdout));
  assert.deepStrictEqual(alle(tmp).sort(), Object.keys(vorher).sort(), t('--pruefen hat Dateien verändert'));

  // Einspielen
  const u = run(['update'], tmp);
  assert.strictEqual(u.status, 0, t(u.stderr));
  const s = sprache === 'en'
    ? { k: 'CONTEXT.md', prot: 'Workbench/logs', upd: 'workbench-update', wf: 'Workbench/Workflows', proj: 'Projects/ServiceCases/CONTEXT.md', regel: 'Workbench/Rules/customer-texts.md', rolle: 'Workbench/Roles/Sales/SYSTEM.md', ablauf: 'Workbench/Workflows/weekly-report.md' }
    : { k: 'KONTEXT.md', prot: 'Werkbank/protokolle', upd: 'werkbank-update', wf: 'Werkbank/Workflows', proj: 'Projekte/Servicefaelle/KONTEXT.md', regel: 'Werkbank/Regeln/kundentexte.md', rolle: 'Werkbank/Rollen/Vertrieb/SYSTEM.md', ablauf: 'Werkbank/Workflows/wochenbericht.md' };
  // Zusatzrolle: ohne Rollen-Ordner wird nichts angelegt und nichts erwähnt (Punkt 2, E7)
  if (!fs.existsSync(path.join(REF, name, 'Werkbank/Rollen/Brueckenbauer'))) {
    for (const d of ['Werkbank/Rollen/Brueckenbauer', 'Werkbank/Konnektoren', 'Workbench/Roles/BridgeBuilder', 'Workbench/Connectors']) {
      assert.ok(!fs.existsSync(path.join(tmp, d)), t(d + ' angelegt'));
    }
    assert.doesNotMatch(u.stdout, /Brückenbauer|Bridge Builder/, t('Zusatzrolle erwähnt'));
  }
  if (name === 'en-v3.0') { // deutsche Struktur, deutscher Nutzerbestand → englische Struktur
    Object.assign(s, { proj: 'Projects/Servicefaelle/CONTEXT.md', regel: 'Workbench/Rules/kundentexte.md', rolle: 'Workbench/Roles/Vertrieb/SYSTEM.md', ablauf: 'Workbench/Workflows/wochenbericht.md' });
  }
  assert.strictEqual(run(['pruefen'], tmp).status, 0, t('pruefen nach Update'));
  for (const f of [s.k, s.proj, s.regel, s.rolle, s.ablauf]) assert.ok(fs.existsSync(path.join(tmp, f)), t(f + ' fehlt nach Update'));
  assert.ok(!fs.existsSync(path.join(tmp, 'Werkbank/Aufgaben/wochenbericht.md')), t('Aufgaben nicht umgezogen'));

  // Nutzerbestand inhaltlich erhalten (Pfade dürfen umgeschrieben sein)
  // Baum in der Verzeichnisstruktur (eingerückter Codeblock): `Aufgaben/` → `Workflows/`, Spalte bleibt (C11)
  const mitNeuenPfaden = (x) => x.replace(/Werkbank\/Aufgaben\//g, sprache === 'en' ? 'Workbench/Workflows/' : 'Werkbank/Workflows/')
    .replace(/^( {4,})Aufgaben\/( +)/gm, (m, a, b) => a + 'Workflows/' + ' '.repeat(Math.max(1, b.length - 1)));
  for (const [alt, neu] of [['Werkbank/Regeln/kundentexte.md', s.regel], ['Workbench/Rules/customer-texts.md', s.regel]]) {
    if (vorher[alt]) assert.strictEqual(fs.readFileSync(path.join(tmp, neu), 'utf8'), vorher[alt], t('Regel verändert'));
  }
  // KONTEXT: Paket fasst den Inhalt nicht an — nur Pfade
  const kNeu = fs.readFileSync(path.join(tmp, s.k), 'utf8');
  if (name === 'en-v3.0') {
    assert.match(kNeu, /Workbench\/Rules\//);
    // C11: Baum in der Verzeichnisstruktur (eingerückter Codeblock) mit umgeschrieben, Spalte bleibt
    assert.match(kNeu, /\n {6}Rules\/ {15}Guardrails/, t('Baum: Rules/'));
    assert.doesNotMatch(kNeu, /^ +(Regeln|Rollen)\//m, t('Baum: alte Ordnernamen'));
  } else assert.strictEqual(kNeu, mitNeuenPfaden(vorher[kontextAlt]), t('KONTEXT verändert'));

  // Lauf-Ordner: Sicherung, Anleitung ohne offene Platzhalter
  const laeufe = fs.readdirSync(path.join(tmp, s.prot)).filter((x) => x.startsWith(s.upd));
  assert.strictEqual(laeufe.length, 1, t('Lauf-Ordner'));
  const lauf = path.join(tmp, s.prot, laeufe[0]);
  const anleitung = fs.readFileSync(path.join(lauf, 'UPDATE.md'), 'utf8');
  assert.ok(!/\{[A-Z_]+\}/.test(anleitung), t('Platzhalter in UPDATE.md'));
  assert.match(anleitung, /10\. (Kein Verweis auf holderbaum\.io|No reference to holderbaum\.io)/, t('Punkt 10 fehlt'));
  // Projektanweisung wird bei jeder Version geprüft (seit 5.0.2: date mit TZ=).
  assert.match(anleitung, /PROJEKTANWEISUNG\. |PROJECT INSTRUCTIONS\. /, t('Projektanweisung fehlt'));
  assert.match(anleitung, /TZ=<(Zeitzone aus der KONTEXT\.md|time zone from CONTEXT\.md)>/, t('Projektanweisung ohne TZ'));
  assert.ok(alle(path.join(lauf, 'alt')).length >= 2, t('Sicherung fehlt'));
  assert.match(anleitung, /^17\. /m, t('Punkt 17 fehlt'));
  if (!fs.existsSync(path.join(REF, name, 'Werkbank/Rollen/Brueckenbauer'))) assert.match(anleitung, /Keine Zusatzrolle aktualisiert|No additional role updated/, t('Punkt 17'));
  assert.ok(fs.existsSync(path.join(lauf, sprache === 'en' ? 'context-template.md' : 'kontext-vorlage.md')));
  // C11: Die Werkbank-Regel zählt nach dem Umzug — EN v3.0 ist nicht gewachsen.
  if (name === 'en-v3.0') assert.match(anleitung, /MODE: ALIGN/, t('Modus nach Umzug'));
  if (version === 'gewachsen') {
    assert.match(anleitung, /MODUS: ERGÄNZEN/, t('Modus'));
    assert.match(anleitung, /Keine Zeile für werkbank\.md/, t('eigenes Regelsystem'));
    assert.ok(fs.existsSync(path.join(tmp, 'Werkbank/Regeln/regelsystem.md')), t('regelsystem.md'));
    assert.ok(fs.existsSync(path.join(lauf, 'eigene-zeilen/Werkbank/Workflows/FORMAT.md')), t('eigene FORMAT-Zeilen'));
  } else assert.match(anleitung, /Original/i, t('Originale nicht erkannt'));

  // Rückgängig in einer Kopie: Stand wie vorher (Lauf-Ordner bleibt)
  {
    const r = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-undo-' + name + '-'));
    kopie(tmp, r);
    const u2 = run(['update', '--rueckgaengig'], r);
    assert.strictEqual(u2.status, 0, t('rückgängig: ' + u2.stderr));
    const nachher = alle(r).filter((x) => !x.startsWith(s.prot + '/' + laeufe[0]));
    assert.deepStrictEqual(nachher.sort(), Object.keys(vorher).sort(), t('rückgängig: Dateiliste'));
    for (const rel of nachher) assert.strictEqual(fs.readFileSync(path.join(r, rel), 'utf8'), vorher[rel], t('rückgängig: ' + rel));
    fs.rmSync(r, { recursive: true, force: true });
  }

  // Zweiter Lauf: nichts mehr zu tun
  const zweit = run(['update'], tmp);
  assert.strictEqual(zweit.status, 0, t(zweit.stderr));
  assert.match(zweit.stdout, new RegExp('(Auf dem aktuellen Stand|Up to date) \\(' + ZIEL.replace('.', '\\.')), t(zweit.stdout));

  fs.rmSync(tmp, { recursive: true, force: true });
  n++;
}

// Paketversion: eine v5-Werkbank ohne oder mit älterem Vermerk ist nicht aktuell — sonst erreichen
// Änderungen außerhalb der Werkzeug-Dateien (Projektanweisung) Werkbänke von 5.0.0/5.0.1/5.0.2 nie.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-paket-'));
  kopie(path.join(REF, 'de-v4.0'), tmp);
  assert.strictEqual(run(['update'], tmp).status, 0);
  const vermerk = path.join(tmp, 'Werkbank/version.txt');
  assert.strictEqual(fs.readFileSync(vermerk, 'utf8'), 'holderbaum-werkbank ' + require('../package.json').version + '\n', 'Paket: Vermerk fehlt');
  assert.match(run(['update'], tmp).stdout, /Auf dem aktuellen Stand/, 'Paket: mit Vermerk aktuell');
  for (const alt of [null, '5.0.0', '5.0.2', '5.0.3-rc.1']) {
    if (alt === null) fs.unlinkSync(vermerk); else fs.writeFileSync(vermerk, 'holderbaum-werkbank ' + alt + '\n');
    const p = run(['update', '--pruefen'], tmp);
    if (alt === '5.0.3-rc.1' && require('../package.json').version.startsWith('5.0.3-rc.1')) continue;
    assert.doesNotMatch(p.stdout, /Auf dem aktuellen Stand/, 'Paket: ' + alt + ' gilt als aktuell');
    assert.match(p.stdout, /Installiertes Paket: /, 'Paket: Befund ohne Paketzeile');
  }
  // Rückgängig löscht nur, was das Paket beim Update angelegt hat — später Entstandenes bleibt
  {
    const k = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-spaeter-'));
    kopie(path.join(REF, 'de-v4.0'), k);
    assert.strictEqual(run(['update'], k).status, 0);
    fs.mkdirSync(path.join(k, 'Projekte/Neu'), { recursive: true });
    fs.writeFileSync(path.join(k, 'Projekte/Neu/KONTEXT.md'), '# Neu\n');
    fs.writeFileSync(path.join(k, 'Werkbank/Regeln/spaeter.md'), '# Später\n');
    const r = run(['update', '--rueckgaengig'], k);
    assert.strictEqual(r.status, 0, r.stderr);
    assert.ok(fs.existsSync(path.join(k, 'Projekte/Neu/KONTEXT.md')), 'Rückgängig: späteres Projekt gelöscht');
    assert.ok(fs.existsSync(path.join(k, 'Werkbank/Regeln/spaeter.md')), 'Rückgängig: spätere Regel gelöscht');
    assert.match(r.stdout, /Seit dem Update entstanden, bleiben: .*spaeter\.md/, 'Rückgängig: Hinweis fehlt');
    assert.ok(!fs.existsSync(path.join(k, 'Werkbank/version.txt')) && !fs.existsSync(path.join(k, 'CLAUDE.md')), 'Rückgängig: Paketdateien geblieben');
    fs.rmSync(k, { recursive: true, force: true });
  }
  // Rückgängig lässt Ordner stehen, die vorher da waren — auch leere
  fs.mkdirSync(path.join(tmp, 'Projekte/Leer'), { recursive: true });
  fs.writeFileSync(vermerk, 'holderbaum-werkbank 5.0.0\n');
  assert.strictEqual(run(['update'], tmp).status, 0);
  assert.strictEqual(run(['update', '--rueckgaengig'], tmp).status, 0);
  assert.ok(fs.existsSync(path.join(tmp, 'Projekte/Leer')), 'Rückgängig: leerer Ordner des Nutzers gelöscht');
  assert.strictEqual(fs.readFileSync(vermerk, 'utf8'), 'holderbaum-werkbank 5.0.0\n', 'Rückgängig: Vermerk nicht zurückgeholt');
  // Werkbank aus 5.0.2: alter Workflow werkbank-update gilt als ausgelieferte Fassung, nicht als eigene Änderung
  fs.copyFileSync(path.join(__dirname, 'referenz/quellen/paket-5.0.2/de/Werkbank/Workflows/werkbank-update.md'),
    path.join(tmp, 'Werkbank/Workflows/werkbank-update.md'));
  const alt502 = run(['update', '--pruefen'], tmp);
  assert.match(alt502.stdout, /Installierte Version: v5\.0 /, 'Paket 5.0.2: Version ' + alt502.stdout);
  assert.doesNotMatch(alt502.stdout, /eigenen Änderungen/, 'Paket 5.0.2: alter Workflow als eigene Änderung erkannt');
  fs.writeFileSync(vermerk, 'holderbaum-werkbank 5.0.0\n');
  const u = run(['update'], tmp);
  assert.strictEqual(u.status, 0, u.stderr);
  const lauf = fs.readdirSync(path.join(tmp, 'Werkbank/protokolle')).filter((x) => x.startsWith('werkbank-update')).sort().pop();
  const anl = fs.readFileSync(path.join(tmp, 'Werkbank/protokolle', lauf, 'UPDATE.md'), 'utf8');
  assert.match(anl, /Nur \(b\) fehlt/, 'Paket: Anleitung ohne Zeile-2-Fall');
  assert.ok(fs.existsSync(path.join(tmp, 'Werkbank/protokolle', lauf, 'alt/Werkbank/version.txt')), 'Paket: Vermerk nicht gesichert');
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Eigene Änderung an einer Werkzeug-Datei wird erkannt und gesichert
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-update-eigen-'));
  kopie(path.join(REF, 'de-v4.0'), tmp);
  const sp = path.join(tmp, 'Werkbank/Rollen/Sparringpartner/SYSTEM.md');
  fs.writeFileSync(sp, fs.readFileSync(sp, 'utf8').replace('## Funktion', '## Funktion\n\nEIGENE ERGÄNZUNG'));
  const u = run(['update'], tmp);
  assert.strictEqual(u.status, 0, u.stderr);
  assert.match(u.stdout, /Installierte Version: v4\.0/);
  assert.match(u.stdout, /eigenen Änderungen: Werkbank\/Rollen\/Sparringpartner\/SYSTEM\.md/);
  const lauf = path.join(tmp, 'Werkbank/protokolle', fs.readdirSync(path.join(tmp, 'Werkbank/protokolle')).find((x) => x.startsWith('werkbank-update')));
  assert.match(fs.readFileSync(path.join(lauf, 'alt/Werkbank/Rollen/Sparringpartner/SYSTEM.md'), 'utf8'), /EIGENE ERGÄNZUNG/);
  assert.match(fs.readFileSync(path.join(lauf, 'UPDATE.md'), 'utf8'), /eigene Regel/);
  const eigen = fs.readFileSync(path.join(lauf, 'eigene-zeilen/Werkbank/Rollen/Sparringpartner/SYSTEM.md'), 'utf8');
  assert.match(eigen, /^\d+: EIGENE ERGÄNZUNG$/m);
  assert.strictEqual(eigen.trim().split('\n').length, 1, 'nur die eigene Zeile: ' + eigen);
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Abgelöste Paket-Fassung 5.0.x (test/referenz/quellen/paket-5.0.*): gilt als unverändert, keine eigenen Zeilen
{
  const QUELLEN = path.join(__dirname, 'referenz', 'quellen');
  for (const paket of fs.readdirSync(QUELLEN).filter((x) => x.startsWith('paket-5.0.'))) {
    for (const [sprache, ref, prot] of [['de', 'de-v4.0', 'Werkbank/protokolle'], ['en', 'en-v4.0', 'Workbench/logs']]) {
      const quelle = path.join(QUELLEN, paket, sprache);
      if (!fs.existsSync(quelle)) continue;
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-update-' + paket + '-'));
      kopie(path.join(REF, ref), tmp);
      assert.strictEqual(run(['update'], tmp).status, 0, paket + ': Update auf aktuelle Fassung');
      for (const p of fs.readdirSync(path.join(tmp, prot))) if (p.includes('-update-')) fs.rmSync(path.join(tmp, prot, p), { recursive: true });
      kopie(quelle, tmp);
      const u = run(['update'], tmp);
      assert.strictEqual(u.status, 0, paket + ': ' + u.stderr);
      assert.match(u.stdout, /(Installierte Version|Installed version): v5\.0 /, paket + ': ' + u.stdout);
      const lauf = path.join(tmp, prot, fs.readdirSync(path.join(tmp, prot)).find((x) => x.includes('-update-')));
      assert.ok(!fs.existsSync(path.join(lauf, 'eigene-zeilen')), paket + ': Zeilen der Fassung als eigene gemeldet');
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
}

// Vorabfassungen 5.1.0-rc.1 bis -rc.4 (npm `next`): frisch eingerichtet + Brückenbauer, dann auf den aktuellen
// Stand. paket-5.1.0-rc.4 enthält die Dateien, in denen sich rc.4 vom aktuellen Stand unterscheidet,
// paket-5.1.0-rc.3, -rc.2 und -rc.1 nur, was sich bei rc.3, rc.2 bzw. rc.1 zusätzlich unterscheidet (rc.1: build-bundle.js).
// Einrichten und Rolle anlegen sind seit rc.2 unverändert; Werkbank = aktuelle Einrichtung + rc-Dateien + Vermerk.
// Erwartet: Version v5.1, keine eigenen Änderungen/Fassungen, keine eigenen Zeilen, danach aktueller Stand.
{
  const QUELLEN = path.join(__dirname, 'referenz', 'quellen');
  const SP = {
    de: { args: [], k: 'KONTEXT.md', rolle: ['rolle', 'brueckenbauer'], v: 'Werkbank/version.txt', prot: 'Werkbank/protokolle' },
    en: { args: ['--en'], k: 'CONTEXT.md', rolle: ['role', 'bridge-builder'], v: 'Workbench/version.txt', prot: 'Workbench/logs' },
  };
  const kette = ['paket-5.1.0-rc.4', 'paket-5.1.0-rc.3', 'paket-5.1.0-rc.2', 'paket-5.1.0-rc.1'];
  for (const [rc, pakete] of [['5.1.0-rc.4', kette.slice(0, 1)], ['5.1.0-rc.3', kette.slice(0, 2)], ['5.1.0-rc.2', kette.slice(0, 3)],
    ['5.1.0-rc.1', kette]]) {
    for (const [sprache, s] of Object.entries(SP)) {
      const t = (m) => rc + ' ' + sprache + ': ' + m;
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-update-' + rc + '-' + sprache + '-'));
      assert.strictEqual(run(s.args, tmp).status, 0, t('Einrichten'));
      fs.writeFileSync(path.join(tmp, s.k), '# Werkbank\n\n## Rollen\n\n| Rolle | Trigger | Laden |\n|---|---|---|\n| Sparringpartner | — | x |\n');
      assert.strictEqual(run(s.rolle, tmp).status, 0, t('Rolle anlegen'));
      const aktuell = Object.fromEntries(alle(tmp).map((r) => [r, fs.readFileSync(path.join(tmp, r), 'utf8')]));
      const rcDateien = new Set();
      for (const paket of pakete) {
        const q = path.join(QUELLEN, paket, sprache);
        assert.ok(fs.existsSync(q), t(paket + ' fehlt'));
        for (const rel of alle(q)) {
          assert.ok(aktuell[rel] !== undefined, t(paket + '/' + rel + ' gibt es in der Werkbank nicht'));
          assert.notStrictEqual(fs.readFileSync(path.join(q, rel), 'utf8'), aktuell[rel], t(paket + '/' + rel + ' gleicht dem aktuellen Stand'));
          rcDateien.add(rel);
        }
        kopie(q, tmp);
      }
      fs.writeFileSync(path.join(tmp, s.v), 'holderbaum-werkbank ' + rc + '\n');
      const EIGEN = /eigenen Änderungen|own changes|Eigene Fassungen|own versions/i;
      const p = run(['update', '--pruefen'], tmp);
      assert.strictEqual(p.status, 0, t(p.stderr));
      assert.match(p.stdout, /(Installierte Version|Installed version): v5\.1 /, t(p.stdout));
      assert.match(p.stdout, new RegExp('(Installiertes Paket|Installed package): ' + rc.replace(/\./g, '\\.')), t(p.stdout));
      assert.doesNotMatch(p.stdout, EIGEN, t(p.stdout));
      const u = run(['update'], tmp);
      assert.strictEqual(u.status, 0, t(u.stderr));
      assert.doesNotMatch(u.stdout, EIGEN, t(u.stdout));
      const lauf = path.join(tmp, s.prot, fs.readdirSync(path.join(tmp, s.prot)).find((x) => x.includes('-update-')));
      assert.ok(!fs.existsSync(path.join(lauf, 'eigene-zeilen')), t('Zeilen der rc-Fassung als eigene gemeldet'));
      for (const rel of rcDateien) assert.strictEqual(fs.readFileSync(path.join(tmp, rel), 'utf8'), aktuell[rel], t('nicht ersetzt: ' + rel));
      assert.strictEqual(fs.readFileSync(path.join(tmp, s.v), 'utf8'), 'holderbaum-werkbank ' + require('../package.json').version + '\n', t('Vermerk'));
      assert.strictEqual(run(['pruefen'], tmp).status, 0, t('pruefen'));
      assert.match(run(['update'], tmp).stdout, /Auf dem aktuellen Stand|Up to date/, t('zweiter Lauf'));
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
}

// Gewachsene Werkbank: eigene Fassung bleibt, eigenes Regelsystem, große KONTEXT.md
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-update-gewachsen-'));
  kopie(path.join(REF, 'de-v3.2'), tmp);
  const sp = path.join(tmp, 'Werkbank/Rollen/Sparringpartner/SYSTEM.md');
  const eigen = '# Sparringpartner\n\n' + Array.from({ length: 80 }, (_, i) => 'Eigene Regel Nummer ' + i + ' für diese Werkbank.').join('\n') + '\n';
  fs.writeFileSync(sp, eigen);
  fs.renameSync(path.join(tmp, 'Werkbank/Regeln/werkbank.md'), path.join(tmp, 'Werkbank/Regeln/regelsystem.md'));
  fs.appendFileSync(path.join(tmp, 'KONTEXT.md'), '\n## Notizen\n\n' + 'x'.repeat(12000) + '\n');
  const p = run(['update', '--pruefen'], tmp);
  assert.match(p.stdout, /Eigene Fassungen, bleiben: Werkbank\/Rollen\/Sparringpartner\/SYSTEM\.md \(\d+ %\)/, p.stdout);
  assert.match(p.stdout, /gewachsene Werkbank/);
  const u = run(['update'], tmp);
  assert.strictEqual(u.status, 0, u.stderr);
  assert.strictEqual(fs.readFileSync(sp, 'utf8'), eigen, 'eigene Fassung überschrieben');
  const lauf = path.join(tmp, 'Werkbank/protokolle', fs.readdirSync(path.join(tmp, 'Werkbank/protokolle')).find((x) => x.startsWith('werkbank-update')));
  assert.ok(fs.existsSync(path.join(lauf, 'neu/Werkbank/Rollen/Sparringpartner/SYSTEM.md')));
  const anl = fs.readFileSync(path.join(lauf, 'UPDATE.md'), 'utf8');
  assert.match(anl, /MODUS: ERGÄNZEN/);
  assert.match(anl, /Keine Zeile für werkbank\.md/);
  assert.match(anl, /EIGENE FASSUNGEN/);
  const pr = run(['pruefen'], tmp);
  assert.strictEqual(pr.status, 0, pr.stderr);
  assert.match(pr.stdout, /Eigene Fassungen \(bleiben\)/);
  assert.match(run(['update'], tmp).stdout, /Auf dem aktuellen Stand/);
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Ohne Werkbank: klare Ablehnung
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-update-leer-'));
  const u = run(['update'], tmp);
  assert.notStrictEqual(u.status, 0);
  assert.match(u.stderr, /Keine Werkbank/);
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Werkbank suchen: Cowork startet im Sandbox-Home, die Werkbank liegt unter mnt/.
{
  const sb = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-suche-'));
  fs.mkdirSync(path.join(sb, 'mnt', 'outputs'), { recursive: true });
  fs.mkdirSync(path.join(sb, 'mnt', 'Fotos'));
  kopie(path.join(REF, 'de-v4.0'), path.join(sb, 'mnt', 'Meine Werkbank'));
  const eine = run(['update', '--pruefen'], sb);
  assert.strictEqual(eine.status, 0, 'Suche: ' + eine.stderr);
  assert.match(eine.stdout, /Werkbank \/ workbench: .*mnt[\\/]Meine Werkbank/, 'Suche: Pfad nicht genannt');
  assert.match(eine.stdout, /Installierte Version: v4\.0 /, 'Suche: ' + eine.stdout);
  const pr = run(['pruefen'], sb);
  assert.match(pr.stdout, /Werkbank \/ workbench: .*mnt[\\/]Meine Werkbank/, 'Suche (pruefen): ' + pr.stdout + pr.stderr);
  kopie(path.join(REF, 'en-v4.0'), path.join(sb, 'mnt', 'Company'));
  const zwei = run(['update'], sb);
  assert.strictEqual(zwei.status, 1, 'Suche: zwei Werkbänke müssen abbrechen');
  assert.match(zwei.stderr, /Meine Werkbank[\s\S]*Company|Company[\s\S]*Meine Werkbank/, 'Suche: Liste fehlt');
  assert.ok(!fs.existsSync(path.join(sb, 'mnt', 'Meine Werkbank', 'Werkbank', 'protokolle', 'x')) &&
    !fs.readdirSync(path.join(sb, 'mnt', 'Meine Werkbank', 'Werkbank', 'protokolle')).some((d) => d.startsWith('werkbank-update-')),
    'Suche: bei zwei Werkbänken darf nichts geändert werden');
  const dir = run(['update', '--pruefen', '--dir', path.join(sb, 'mnt', 'Company')], sb);
  assert.strictEqual(dir.status, 0, 'Suche --dir: ' + dir.stderr);
  const leer = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-leer-'));
  const keine = run(['update'], leer);
  assert.strictEqual(keine.status, 1, 'Suche: ohne Werkbank muss abbrechen');
  assert.match(keine.stderr, /Keine Werkbank gefunden/);
}

// ---------------------------------------------------------------- Zusatzrolle Brückenbauer

const BB = 'de-v5.0-brueckenbauer-v1.4';
const INHALT = path.join(__dirname, '..', 'werkbank');
const QBB = path.join(__dirname, 'referenz', 'quellen', 'brueckenbauer-v1.x');
const lies = (p) => fs.readFileSync(p, 'utf8');
const ROLLE = 'Werkbank/Rollen/Brueckenbauer';
const PQ = path.join(INHALT, 'de', 'zusatz', 'brueckenbauer');
const laufVon = (tmp, prot = 'Werkbank/protokolle') => path.join(tmp, prot, fs.readdirSync(path.join(tmp, prot)).filter((x) => x.includes('-update-')).sort().pop());
const stand = (dir, praefix) => Object.fromEntries(alle(dir).filter((r) => r.startsWith(praefix)).map((r) => [r, fs.readFileSync(path.join(dir, r))]));
// Bauwerkzeuge einer v1.x-Installation aus install.txt (Heredocs) in eine Werkbank schreiben.
function v1Installieren(ziel, quelle, konn) {
  const text = lies(path.join(quelle, 'install.txt')).replace(/\r\n/g, '\n');
  for (const m of text.matchAll(/^cat > "\$DEST\/([^"]+)" <<'(\w+)'\n([\s\S]*?)^\2$/gm)) {
    fs.mkdirSync(path.dirname(path.join(ziel, konn, m[1])), { recursive: true });
    fs.writeFileSync(path.join(ziel, konn, m[1]), m[3]);
  }
}

// v1.4 → v5.1: Rolle ersetzt, Register, Konnektor, Log, Deliverable, build-bundle.sh unverändert
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-bb-'));
  kopie(path.join(REF, BB), tmp);
  fs.mkdirSync(path.join(tmp, '.git'));
  fs.writeFileSync(path.join(tmp, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  const vorher = stand(tmp, '');
  const p = run(['update', '--pruefen'], tmp);
  assert.match(p.stdout, /Brückenbauer: v1\.4 → v5\.1/, 'BB: Befund ' + p.stdout);
  const u = run(['update'], tmp);
  assert.strictEqual(u.status, 0, 'BB: ' + u.stderr);
  assert.match(u.stdout, /Brückenbauer: v1\.4 → v5\.1/, 'BB: Bericht ' + u.stdout);
  for (const rel of alle(PQ).filter((r) => r !== ROLLE + '/anbindungen.md')) {
    assert.strictEqual(lies(path.join(tmp, rel)), lies(path.join(PQ, rel)), 'BB: nicht ersetzt: ' + rel);
  }
  for (const rel of Object.keys(vorher).filter((r) => r === ROLLE + '/anbindungen.md' || r.startsWith('Werkbank/Konnektoren/werkbank-test/') ||
    r.startsWith('Werkbank/Konnektoren/Deliverables/') || r === 'Werkbank/Konnektoren/bin/build-bundle.sh' || r.startsWith('.git/'))) {
    assert.ok(fs.readFileSync(path.join(tmp, rel)).equals(vorher[rel]), 'BB: verändert: ' + rel);
  }
  const lauf = laufVon(tmp);
  const vorherTxt = lies(path.join(lauf, 'vorher.txt'));
  assert.doesNotMatch(vorherTxt, /node_modules|^\.git\//m, 'BB: node_modules/.git in vorher.txt');
  assert.ok(!alle(path.join(lauf, 'alt')).some((r) => r.includes('node_modules')), 'BB: node_modules gesichert');
  assert.ok(fs.existsSync(path.join(lauf, 'alt', ROLLE, 'SYSTEM.md')), 'BB: Rolle nicht gesichert');
  assert.ok(!fs.existsSync(path.join(lauf, 'alt', ROLLE, 'anbindungen.md')), 'BB: Register als Werkzeug gesichert');
  assert.match(lies(path.join(lauf, 'neu.txt')), /Werkbank\/Konnektoren\/bin\/build-bundle\.js/, 'BB: neu.txt');
  const anl = lies(path.join(lauf, 'UPDATE.md'));
  assert.match(anl, /17\. [\s\S]*Brückenbauer:\n\n[\s\S]*das der Brückenbauer \(v1\) nicht baut/, 'BB: Punkt 17 ohne Abschnitt aus brueckenbauer.md');
  assert.match(anl, /Original/, 'BB: Originale nicht erkannt');
  assert.ok(!fs.existsSync(path.join(lauf, 'eigene-zeilen')), 'BB: v1.4 als eigene Zeilen gemeldet');
  // Rückgängig: v1.4 zurück, build-bundle.js weg, Rest unverändert
  const r = run(['update', '--rueckgaengig'], tmp);
  assert.strictEqual(r.status, 0, r.stderr);
  for (const [rel, inhalt] of Object.entries(vorher)) assert.ok(fs.readFileSync(path.join(tmp, rel)).equals(inhalt), 'BB rückgängig: ' + rel);
  assert.ok(!fs.existsSync(path.join(tmp, 'Werkbank/Konnektoren/bin/build-bundle.js')), 'BB rückgängig: build-bundle.js geblieben');
  // Modus ERGÄNZEN: Punkt 17 gilt auch dort
  fs.appendFileSync(path.join(tmp, 'KONTEXT.md'), '\n## Notizen\n\n' + 'x'.repeat(12000) + '\n');
  assert.strictEqual(run(['update'], tmp).status, 0);
  const anl2 = lies(path.join(laufVon(tmp), 'UPDATE.md'));
  assert.match(anl2, /MODUS: ERGÄNZEN[\s\S]*1, 4, 7, 10, 16 und 17/, 'BB: ERGÄNZEN ohne Punkt 17');
  assert.match(anl2, /das der Brückenbauer \(v1\) nicht baut/, 'BB: ERGÄNZEN ohne Zeilen-Ersatz');
  fs.rmSync(tmp, { recursive: true, force: true });
}

// v1.0–v1.4 (alle Fassungen aus dem Content-Repo, DE und EN): erkannt und ersetzt, keine eigenen Zeilen
{
  const EN = { rolle: 'Workbench/Roles/BridgeBuilder', konn: 'Workbench/Connectors', prot: 'Workbench/logs' };
  for (const v of fs.readdirSync(QBB).filter((x) => /^v\d/.test(x)).sort()) {
    for (const sprache of ['de', 'en']) {
      const q = path.join(QBB, v, sprache);
      if (!fs.existsSync(q)) continue;
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-bb-' + v + '-' + sprache + '-'));
      let rolle = ROLLE; let konn = 'Werkbank/Konnektoren'; let prot = 'Werkbank/protokolle';
      if (sprache === 'de') {
        kopie(path.join(REF, BB), tmp);
        fs.rmSync(path.join(tmp, konn, 'bin'), { recursive: true }); fs.rmSync(path.join(tmp, konn, '_vorlage'), { recursive: true });
        for (const f of ['SYSTEM.md', 'bau-anleitung.md']) fs.copyFileSync(path.join(q, f), path.join(tmp, rolle, f));
      } else {
        ({ rolle, konn, prot } = EN);
        kopie(path.join(REF, 'en-v4.0'), tmp);
        kopie(path.join(__dirname, 'referenz', 'quellen', 'paket-5.0.3', 'en'), tmp);
        fs.writeFileSync(path.join(tmp, 'Workbench/version.txt'), 'holderbaum-werkbank 5.0.3\n');
        fs.mkdirSync(path.join(tmp, rolle), { recursive: true });
        for (const f of ['SYSTEM.md', 'build-guide.md']) fs.copyFileSync(path.join(q, f), path.join(tmp, rolle, f));
        fs.writeFileSync(path.join(tmp, rolle, 'connections.md'), '# My connections\n');
      }
      v1Installieren(tmp, q, konn);
      const tt = (m) => 'BB ' + v + ' ' + sprache + ': ' + m;
      const vorher = stand(tmp, '');
      const u = run(['update'], tmp);
      assert.strictEqual(u.status, 0, tt(u.stderr));
      // Version wie im Ordnernamen (Kopfzeile der SYSTEM.md), z. B. EN v1.2 aus ffa6e5fd
      assert.match(u.stdout, new RegExp('(Brückenbauer|Bridge Builder): ' + v.match(/^v\d+\.\d+/)[0].replace('.', '\\.') + ' → v5\\.1'), tt(u.stdout));
      assert.doesNotMatch(u.stdout, /Dateien mit eigenen Änderungen|files with own changes|eigene Fassungen|own versions/, tt(u.stdout));
      assert.ok(!fs.existsSync(path.join(laufVon(tmp, prot), 'eigene-zeilen')), tt('eigene Zeilen gemeldet'));
      assert.ok(fs.existsSync(path.join(tmp, konn, 'bin', 'build-bundle.js')) && fs.existsSync(path.join(tmp, konn, 'bin', 'build-bundle.sh')), tt('Bauskripte'));
      if (sprache === 'en') {
        // H5: EN v1.x hat `_vorlage/` mit `KONTEXT.md` — das Update zieht nach `_template/` mit `CONTEXT.md` um
        // (Umzug mit Sicherung, before.txt, new.txt) und ersetzt die Dateien dort; `_vorlage/` ist danach weg.
        assert.ok(!fs.existsSync(path.join(tmp, konn, '_vorlage')), tt('_vorlage nach dem Update noch da'));
        const tq = path.join(INHALT, 'en', 'zusatz', 'bridge-builder', konn, '_template');
        for (const rel of alle(tq)) assert.strictEqual(lies(path.join(tmp, konn, '_template', rel)), lies(path.join(tq, rel)), tt('_template: ' + rel));
        assert.ok(!fs.existsSync(path.join(tmp, konn, '_template', 'KONTEXT.md')), tt('KONTEXT.md in _template'));
        const lauf = laufVon(tmp, prot);
        assert.ok(fs.existsSync(path.join(lauf, 'alt', konn, '_vorlage', 'KONTEXT.md')), tt('_vorlage nicht gesichert'));
        assert.match(lies(path.join(lauf, 'before.txt')), /^Workbench\/Connectors\/_vorlage\/package\.json$/m, tt('before.txt'));
        assert.match(lies(path.join(lauf, 'new.txt')), /^Workbench\/Connectors\/_template\/CONTEXT\.md$/m, tt('new.txt'));
        assert.match(u.stdout, /Structure move: Workbench\/Connectors\/_vorlage\/ → Workbench\/Connectors\/_template\//, tt(u.stdout));
      }
      assert.strictEqual(run(['pruefen'], tmp).status, 0, tt('pruefen'));
      assert.match(run(['update'], tmp).stdout, /Auf dem aktuellen Stand|Up to date/, tt('zweiter Lauf'));
      if (sprache === 'en') {
        // Rückgängig: `_vorlage/` mit KONTEXT.md zurück, `_template/` weg, alles wie vorher
        const r = run(['update', '--rueckgaengig'], tmp);
        assert.strictEqual(r.status, 0, tt(r.stderr));
        for (const [rel, inhalt] of Object.entries(vorher)) assert.ok(fs.existsSync(path.join(tmp, rel)) && fs.readFileSync(path.join(tmp, rel)).equals(inhalt), tt('rückgängig: ' + rel));
        assert.ok(!fs.existsSync(path.join(tmp, konn, '_template')), tt('rückgängig: _template geblieben'));
      }
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
}

// EN v1.2: Vorlage-Umzug mit eigener Fassung (Vermerk) in `_vorlage/` und Verweis in einer Datei des Nutzers
{
  const q = path.join(QBB, 'v1.2', 'en');
  const konn = 'Workbench/Connectors';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-bb-vorlage-'));
  kopie(path.join(REF, 'en-v4.0'), tmp);
  kopie(path.join(__dirname, 'referenz', 'quellen', 'paket-5.0.3', 'en'), tmp);
  fs.writeFileSync(path.join(tmp, 'Workbench/version.txt'), 'holderbaum-werkbank 5.0.3\n');
  fs.mkdirSync(path.join(tmp, 'Workbench/Roles/BridgeBuilder'), { recursive: true });
  for (const f of ['SYSTEM.md', 'build-guide.md']) fs.copyFileSync(path.join(q, f), path.join(tmp, 'Workbench/Roles/BridgeBuilder', f));
  v1Installieren(tmp, q, konn);
  const idx = path.join(tmp, konn, '_vorlage/src/index.ts');
  fs.writeFileSync(idx, '// own version\n' + lies(idx));
  const eigen = lies(idx);
  const notiz = path.join(tmp, 'Projects/Notes/CONTEXT.md');
  fs.mkdirSync(path.dirname(notiz), { recursive: true });
  fs.writeFileSync(notiz, '# Notes\n\nTemplate: Workbench/Connectors/_vorlage/manifest.json\n');
  const vorher = stand(tmp, '');
  const u = run(['update'], tmp);
  const tt = (m) => 'BB EN Vorlage-Umzug: ' + m;
  assert.strictEqual(u.status, 0, tt(u.stderr));
  assert.strictEqual(lies(path.join(tmp, konn, '_template/src/index.ts')), eigen, tt('eigene Fassung ersetzt'));
  assert.match(u.stdout, /own versions, kept: Workbench\/Connectors\/_template\/src\/index\.ts \(marked\)/, tt(u.stdout));
  assert.strictEqual(lies(notiz), '# Notes\n\nTemplate: Workbench/Connectors/_template/manifest.json\n', tt('Verweis nicht umgeschrieben'));
  assert.ok(!fs.existsSync(path.join(tmp, konn, '_vorlage')), tt('_vorlage geblieben'));
  const r = run(['update', '--rueckgaengig'], tmp);
  assert.strictEqual(r.status, 0, tt(r.stderr));
  for (const [rel, inhalt] of Object.entries(vorher)) assert.ok(fs.existsSync(path.join(tmp, rel)) && fs.readFileSync(path.join(tmp, rel)).equals(inhalt), tt('rückgängig: ' + rel));
  assert.ok(!fs.existsSync(path.join(tmp, konn, '_template')), tt('rückgängig: _template geblieben'));
  fs.rmSync(tmp, { recursive: true, force: true });
}

// v1.4 mit eigener Zeile: herausgelöst, Rolle trotzdem ersetzt
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-bb-eigen-'));
  kopie(path.join(REF, BB), tmp);
  const sys = path.join(tmp, ROLLE, 'SYSTEM.md');
  fs.writeFileSync(sys, lies(sys).replace('## Deine Identität', '## Deine Identität\n\nEIGENE ZEILE FÜR DEN BRÜCKENBAUER'));
  const u = run(['update'], tmp);
  assert.strictEqual(u.status, 0, u.stderr);
  assert.match(u.stdout, /Brückenbauer, Dateien mit eigenen Änderungen: Werkbank\/Rollen\/Brueckenbauer\/SYSTEM\.md/, u.stdout);
  const lauf = laufVon(tmp);
  const eigen = lies(path.join(lauf, 'eigene-zeilen', ROLLE, 'SYSTEM.md'));
  assert.match(eigen, /^\d+: EIGENE ZEILE FÜR DEN BRÜCKENBAUER$/m);
  assert.strictEqual(eigen.trim().split('\n').length, 1, 'BB eigen: nur die eigene Zeile: ' + eigen);
  assert.match(lies(path.join(lauf, 'UPDATE.md')), /eigene Regel/);
  assert.strictEqual(lies(sys), lies(path.join(PQ, ROLLE, 'SYSTEM.md')), 'BB eigen: nicht ersetzt');
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Jakob-artige Fassung: umformuliert (eigener Anteil < 0,5), Konnektoren-Ordner fehlt, eigene Index-Zeile.
// Mit Vermerk `<!-- eigene Fassung -->` bleibt sie (E5 A); ohne Vermerk wird sie ersetzt. Keine Bauwerkzeuge (E7 A).
{
  for (const vermerk of [true, false]) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-bb-jakob-'));
    kopie(path.join(REF, BB), tmp);
    fs.rmSync(path.join(tmp, 'Werkbank/Konnektoren'), { recursive: true });
    const k = path.join(tmp, 'KONTEXT.md');
    fs.writeFileSync(k, lies(k).replace(/^\| Brückenbauer \|.*$/m, '| Brückenbauer | "Brückenbauer", Konnektor bauen | [[Werkbank/Rollen/Brueckenbauer/SYSTEM.md]] |'));
    const dateien = {};
    for (const f of ['SYSTEM.md', 'bau-anleitung.md']) {
      const p = path.join(tmp, ROLLE, f);
      let n = 0;
      const zeilen = lies(p).split('\n').map((z) => (z.trim() && n++ % 3 === 0 ? z.replace(/\bDu\b/g, 'Der Brückenbauer').replace(/\bdu\b/g, 'er') + ' (Studio)' : z));
      if (vermerk) zeilen.splice(1, 0, '<!-- eigene Fassung -->');
      fs.writeFileSync(p, zeilen.join('\n'));
      dateien[f] = lies(p);
    }
    const kVorher = lies(k);
    const u = run(['update'], tmp);
    const tt = (m) => 'BB Jakob (' + (vermerk ? 'mit' : 'ohne') + ' Vermerk): ' + m;
    assert.strictEqual(u.status, 0, tt(u.stderr));
    assert.match(u.stdout, /Brückenbauer: Bauwerkzeuge nicht gefunden \(Werkbank\/Konnektoren\/ fehlt\)/, tt(u.stdout));
    assert.ok(!fs.existsSync(path.join(tmp, 'Werkbank/Konnektoren')), tt('Konnektoren angelegt'));
    assert.strictEqual(lies(k), kVorher, tt('KONTEXT verändert'));
    for (const f of Object.keys(dateien)) {
      if (vermerk) assert.strictEqual(lies(path.join(tmp, ROLLE, f)), dateien[f], tt(f + ' verändert'));
      else assert.strictEqual(lies(path.join(tmp, ROLLE, f)), lies(path.join(PQ, ROLLE, f)), tt(f + ' nicht ersetzt'));
    }
    if (vermerk) {
      assert.match(u.stdout, /Brückenbauer, eigene Fassungen, bleiben: .*SYSTEM\.md \(Vermerk\)/, tt(u.stdout));
      assert.ok(fs.existsSync(path.join(laufVon(tmp), 'neu', ROLLE, 'SYSTEM.md')), tt('neue Fassung zur Ansicht fehlt'));
      assert.match(lies(path.join(laufVon(tmp), 'UPDATE.md')), /EIGENE FASSUNGEN/, tt('Anleitung'));
      // Eigene Rolle: keine neuen Begleitdateien daneben (die eigene SYSTEM.md lädt sie nicht), nur zur Ansicht unter neu/ (C5)
      for (const f of ['umgebungen.md', 'schluessel.md']) {
        assert.ok(!fs.existsSync(path.join(tmp, ROLLE, f)), tt(f + ' neben der eigenen Rolle angelegt'));
        assert.ok(fs.existsSync(path.join(laufVon(tmp), 'neu', ROLLE, f)), tt(f + ' fehlt unter neu/'));
      }
      assert.match(u.stdout, /Brückenbauer: v\d+\.\d+, eigene Fassung bleibt, nichts geändert/, tt(u.stdout));
      assert.doesNotMatch(u.stdout, /Brückenbauer: v\d+\.\d+ → v/, tt('Versionssprung trotz eigener Fassung: ' + u.stdout));
      const anl = lies(path.join(laufVon(tmp), 'UPDATE.md'));
      assert.doesNotMatch(anl, /alle Werkzeug-Dateien waren Originale/, tt('Schritt A widerspricht der Liste eigener Fassungen'));
      assert.match(anl, /Sonst keine eigenen Änderungen\. Weiter mit Schritt B\./, tt('Schritt A'));
      const zweit = run(['update'], tmp);
      assert.match(zweit.stdout, /Auf dem aktuellen Stand/, tt('zweiter Lauf: ' + zweit.stdout));
    }
    assert.strictEqual(run(['pruefen'], tmp).status, 0, tt('pruefen'));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// Schutzvermerk auch bei Werkzeug-Dateien (auch FORMAT.md)
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-vermerk-'));
  kopie(path.join(REF, 'de-v4.0'), tmp);
  const geschuetzt = {};
  for (const rel of ['Werkbank/Rollen/Sparringpartner/SYSTEM.md', 'Werkbank/Workflows/FORMAT.md']) {
    const p = path.join(tmp, rel);
    fs.writeFileSync(p, '<!-- eigene Fassung -->\n' + lies(p));
    geschuetzt[rel] = lies(p);
  }
  const u = run(['update'], tmp);
  assert.strictEqual(u.status, 0, u.stderr);
  for (const [rel, inhalt] of Object.entries(geschuetzt)) assert.strictEqual(lies(path.join(tmp, rel)), inhalt, 'Vermerk: ' + rel + ' ersetzt');
  assert.match(u.stdout, /Eigene Fassungen, bleiben: .*Sparringpartner\/SYSTEM\.md/, u.stdout);
  assert.strictEqual(run(['pruefen'], tmp).status, 0, 'Vermerk: pruefen');
  fs.rmSync(tmp, { recursive: true, force: true });
}

// node_modules und .git: nicht in vorher.txt, nicht gesichert, nicht kopiert, nicht im Budget (Punkt 14) — auch beim Struktur-Umzug
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-node-modules-'));
  kopie(path.join(REF, 'en-v3.0'), tmp);
  for (let i = 0; i < 30; i++) {
    fs.mkdirSync(path.join(tmp, 'Werkbank/Konnektoren/werkbank-x/node_modules/p' + i), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'Werkbank/Konnektoren/werkbank-x/node_modules/p' + i, 'index.js'), '1\n');
  }
  fs.mkdirSync(path.join(tmp, 'Werkbank/Rollen/Vertrieb/node_modules/x'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'Werkbank/Rollen/Vertrieb/node_modules/x/SYSTEM.md'), 'y'.repeat(20000));
  fs.mkdirSync(path.join(tmp, '.git'));
  fs.writeFileSync(path.join(tmp, '.git/HEAD'), 'x\n');
  const u = run(['update'], tmp);
  assert.strictEqual(u.status, 0, u.stderr);
  const lauf = laufVon(tmp, 'Workbench/logs');
  assert.doesNotMatch(lies(path.join(lauf, 'before.txt')), /node_modules|\.git\//, 'node_modules: before.txt');
  assert.ok(!alle(path.join(lauf, 'alt')).some((r) => /node_modules|\.git\//.test(r)), 'node_modules: gesichert');
  assert.ok(fs.existsSync(path.join(tmp, 'Workbench/Konnektoren/werkbank-x/node_modules/p29/index.js')), 'node_modules: beim Umzug verloren');
  assert.ok(fs.existsSync(path.join(tmp, '.git/HEAD')), '.git verloren');
  assert.doesNotMatch(run(['pruefen'], tmp).stdout, /node_modules/, 'node_modules: im Budget');
  fs.rmSync(tmp, { recursive: true, force: true });
}

// C11: EN v3.0 mit großer KONTEXT.md (Modus ADD) — die Werkbank-Regel liegt nach dem Umzug unter
// Workbench/Rules/workbench.md, also kein Satz „own rule … No row for workbench.md".
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-umzug-add-'));
  kopie(path.join(REF, 'en-v3.0'), tmp);
  fs.appendFileSync(path.join(tmp, 'KONTEXT.md'), '\n## Notes\n\n' + 'Own note line for this workbench.\n'.repeat(400));
  const u = run(['update'], tmp);
  assert.strictEqual(u.status, 0, u.stderr);
  const anl = lies(path.join(laufVon(tmp, 'Workbench/logs'), 'UPDATE.md'));
  assert.match(anl, /MODE: ADD/, 'C11: Modus');
  assert.ok(fs.existsSync(path.join(tmp, 'Workbench/Rules/workbench.md')), 'C11: Regel umgezogen');
  assert.doesNotMatch(anl, /No row for workbench\.md/, 'C11: regelFehlt vor dem Umzug berechnet');
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Rolle per Befehl in DE und EN: Update danach idempotent, Rückgängig nach einem späteren Paket-Update
for (const [args, befehl, prot] of [[[], ['rolle', 'brueckenbauer'], 'Werkbank/protokolle'], [['--en'], ['role', 'bridge-builder'], 'Workbench/logs']]) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-rolle-update-'));
  assert.strictEqual(run(args, tmp).status, 0);
  fs.writeFileSync(path.join(tmp, args.length ? 'CONTEXT.md' : 'KONTEXT.md'), '# W\n\n## Rollen\n\n| Rolle | Trigger | Laden |\n|---|---|---|\n');
  const r = run(befehl, tmp);
  assert.strictEqual(r.status, 0, befehl.join(' ') + ': ' + r.stderr);
  // Neue Werkbank: EN-Vorlage heißt `_template/`, DE `_vorlage/` — je genau eine
  const konn = args.length ? 'Workbench/Connectors' : 'Werkbank/Konnektoren';
  assert.ok(fs.existsSync(path.join(tmp, konn, args.length ? '_template' : '_vorlage', 'package.json')), befehl.join(' ') + ': Vorlage fehlt');
  assert.ok(!fs.existsSync(path.join(tmp, konn, args.length ? '_vorlage' : '_template')), befehl.join(' ') + ': zweite Vorlage');
  const u = run(['update'], tmp);
  assert.match(u.stdout, /Auf dem aktuellen Stand|Up to date/, befehl.join(' ') + ': Update nicht idempotent ' + u.stdout);
  assert.ok(!fs.existsSync(path.join(tmp, prot)) || !fs.readdirSync(path.join(tmp, prot)).some((d) => d.includes('-update-')), befehl.join(' ') + ': Update-Lauf angelegt');
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('update: ok (' + n + ' Referenz-Werkbänke, Werkbank-Suche, Zusatzrolle)');
