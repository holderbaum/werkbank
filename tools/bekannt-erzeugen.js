#!/usr/bin/env node
'use strict';
// Erzeugt lib/bekannt.json: Prüfsumme jeder je ausgelieferten Werkzeug-Datei →
// Versionen, in denen sie so ausgeliefert wurde, und Sprache. Quelle: die
// Referenz-Werkbänke (test/referenz/werkbaenke), die aktuelle Vorlage, die
// Zusatzrollen (werkbank/<sprache>/zusatz/) und deren Vorgänger außerhalb des
// Pakets (test/referenz/quellen/brueckenbauer-v1.x/). lib/zeilen.json: jede Zeile
// dieser Dateien (Prüfsumme), Grundlage für „eigene Zeilen“.
// Aufruf aus der Repo-Wurzel: node tools/bekannt-erzeugen.js [--pruefen]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const WURZEL = path.join(__dirname, '..');
const norm = (t) => t.replace(/\r\n/g, '\n').replace(/\s+$/, '') + '\n';
const summe = (p) => crypto.createHash('sha256').update(norm(fs.readFileSync(p, 'utf8'))).digest('hex');
const PKG = require('../package.json');
const AKTUELL = 'v' + PKG.version.split('.').slice(0, 2).join('.');
const PFADE = [
  'Werkbank/Regeln/werkbank.md', 'Werkbank/Rollen/Sparringpartner/SYSTEM.md',
  'Werkbank/Workflows/FORMAT.md', 'Werkbank/Aufgaben/FORMAT.md',
  'Workbench/Rules/workbench.md', 'Workbench/Roles/SparringPartner/SYSTEM.md', 'Workbench/Workflows/FORMAT.md',
];

function alle(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) out.push(...alle(dir, r)); else out.push(r);
  }
  return out;
}

const bekannt = {};
const zeilen = new Set();
const zeilenSumme = (z) => crypto.createHash('sha256').update(z.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8);
function eintragen(datei, version, sprache) { eintragenText(fs.readFileSync(datei, 'utf8'), version, sprache); }
function eintragenText(text, version, sprache) {
  for (const z of norm(text).split('\n')) if (z.trim()) zeilen.add(zeilenSumme(z));
  const h = crypto.createHash('sha256').update(norm(text)).digest('hex');
  const e = bekannt[h] || (bekannt[h] = { sprache, versionen: [] });
  if (!e.versionen.includes(version)) e.versionen.push(version);
}

const ref = path.join(WURZEL, 'test/referenz/werkbaenke');
for (const name of fs.readdirSync(ref).sort()) {
  const [sprache, version] = name.split('-');
  if (!/^v\d/.test(version)) continue; // gewachsene Referenzen sind keine ausgelieferten Fassungen
  for (const rel of PFADE) {
    const p = path.join(ref, name, rel);
    if (fs.existsSync(p)) eintragen(p, version, sprache);
  }
}
for (const sprache of ['de', 'en']) {
  const v = path.join(WURZEL, 'werkbank', sprache, 'vorlage');
  if (!fs.existsSync(v)) continue;
  for (const rel of alle(v)) eintragen(path.join(v, rel), AKTUELL, sprache);
}
// Abgelöste Paket-Fassungen (test/referenz/quellen/paket-<version>/<sprache>/, Pfade wie in der Werkbank):
// Vorlage- und Zusatzrollen-Dateien, die eine spätere Fassung geändert hat, so wie sie ausgeliefert wurden —
// bleiben „unverändert". Auch Vorabfassungen (paket-5.1.0-rc.1 bis -rc.4: npm `next`); Version = Major.Minor (v5.1).
const quellen = path.join(WURZEL, 'test/referenz/quellen');
for (const name of fs.readdirSync(quellen).filter((n) => n.startsWith('paket-')).sort()) {
  const version = 'v' + name.slice('paket-'.length).split('.').slice(0, 2).join('.');
  for (const sprache of ['de', 'en']) {
    const d = path.join(quellen, name, sprache);
    if (fs.existsSync(d)) for (const rel of alle(d)) eintragen(path.join(d, rel), version, sprache);
  }
}
// Zusatzrollen der aktuellen Fassung (Rolle, Register, Bauwerkzeuge, Konnektor-Vorlage).
for (const sprache of ['de', 'en']) {
  const z = path.join(WURZEL, 'werkbank', sprache, 'zusatz');
  if (!fs.existsSync(z)) continue;
  for (const name of fs.readdirSync(z).sort()) {
    const d = path.join(z, name);
    if (!fs.statSync(d).isDirectory()) continue;
    for (const rel of alle(d)) eintragen(path.join(d, rel), AKTUELL, sprache);
  }
}
// Brückenbauer v1.0–v1.4 (Content-Repo, test/referenz/quellen/brueckenbauer-v1.x/<version>[-<commit>]/<sprache>/):
// Rolle und Bau-Anleitung wie veröffentlicht; die Bauwerkzeuge stecken als Heredocs in install.txt.
const BB = path.join(quellen, 'brueckenbauer-v1.x');
const HEREDOC = /^cat > "\$DEST\/([^"]+)" <<'(\w+)'\n([\s\S]*?)^\2$/gm;
if (fs.existsSync(BB)) {
  for (const name of fs.readdirSync(BB).sort()) {
    const m = /^v(\d+\.\d+)(?:-|$)/.exec(name);
    if (!m) continue;
    for (const sprache of ['de', 'en']) {
      const d = path.join(BB, name, sprache);
      if (!fs.existsSync(d)) continue;
      for (const datei of ['SYSTEM.md', 'bau-anleitung.md', 'build-guide.md']) {
        if (fs.existsSync(path.join(d, datei))) eintragen(path.join(d, datei), 'v' + m[1], sprache);
      }
      if (fs.existsSync(path.join(d, 'install.txt'))) {
        for (const h of fs.readFileSync(path.join(d, 'install.txt'), 'utf8').replace(/\r\n/g, '\n').matchAll(HEREDOC)) {
          if (h[3].trim()) eintragenText(h[3], 'v' + m[1], sprache);
        }
      }
    }
  }
}
const sortiert = {};
for (const k of Object.keys(bekannt).sort()) sortiert[k] = bekannt[k];
const json = JSON.stringify(sortiert, null, 1) + '\n';
const ziel = path.join(WURZEL, 'lib/bekannt.json');
const zeilenZiel = path.join(WURZEL, 'lib/zeilen.json');
const zeilenJson = JSON.stringify([...zeilen].sort()) + '\n';
if (process.argv.includes('--pruefen')) {
  // Zeilenenden egal: im Windows-Checkout (Git autocrlf) haben die JSON-Dateien CRLF.
  const stand = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  if (!fs.existsSync(ziel) || stand(ziel) !== json || !fs.existsSync(zeilenZiel) || stand(zeilenZiel) !== zeilenJson) {
    console.error('lib/bekannt.json oder lib/zeilen.json ist veraltet: node tools/bekannt-erzeugen.js');
    process.exit(1);
  }
} else {
  fs.writeFileSync(ziel, json);
  fs.writeFileSync(zeilenZiel, zeilenJson);
  console.log(Object.keys(bekannt).length + ' Prüfsummen → lib/bekannt.json, ' + zeilen.size + ' Zeilen → lib/zeilen.json');
}
