#!/usr/bin/env node
'use strict';

// holderbaum-werkbank — richtet eine Werkbank ein, prüft und aktualisiert sie.
// Keine Abhängigkeiten. Eigene Dateien des Nutzers werden nie überschrieben.
//
//   npx holderbaum-werkbank@latest                 einrichten
//   npx holderbaum-werkbank@latest update          aktualisieren (--pruefen: nur anzeigen)
//   npx holderbaum-werkbank@latest pruefen         Werkzeuge prüfen
//   npx holderbaum-werkbank@latest rolle <name>    Zusatzrolle anlegen (EN: role <name>)

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PKG = require('../package.json');
const VERSION = 'v' + PKG.version.split('.').slice(0, 2).join('.');
const INHALT = path.join(__dirname, '..', 'werkbank');
const BEKANNT = require('../lib/bekannt.json');
const ZEILEN = new Set(require('../lib/zeilen.json'));
const MARKER = ['===== HOLDERBAUM-WERKSTATT · DATEI VOLLSTÄNDIG GELADEN =====',
  '===== HOLDERBAUM WERKSTATT · FILE FULLY LOADED =====']; // de, en

// Struktur je Sprache. Pfade relativ zur Werkbank-Wurzel.
const STRUKTUR = {
  de: {
    kontext: 'KONTEXT.md', vorlage: 'kontext-vorlage.md', regeln: 'Werkbank/Regeln', rollen: 'Werkbank/Rollen',
    workflows: 'Werkbank/Workflows', protokolle: 'Werkbank/protokolle', projekte: 'Projekte',
    quellen: ['Quellen/unterlagen', 'Quellen/website'], laufMd: 'lauf.md', kladde: 'kladde',
    setup: 'werkbank-setup', update: 'werkbank-update', paket: 'Werkbank/version.txt',
    konnektoren: 'Werkbank/Konnektoren',
  },
  en: {
    kontext: 'CONTEXT.md', vorlage: 'context-template.md', regeln: 'Workbench/Rules', rollen: 'Workbench/Roles',
    workflows: 'Workbench/Workflows', protokolle: 'Workbench/logs', projekte: 'Projects',
    quellen: ['Sources/documents', 'Sources/website'], laufMd: 'run.md', kladde: 'scratch',
    setup: 'workbench-setup', update: 'workbench-update', paket: 'Workbench/version.txt',
    konnektoren: 'Workbench/Connectors',
  },
};

// Zusatzrollen: nur auf Befehl (`rolle <name>`), nie beim Einrichten. Quelle im Paket:
// werkbank/<sprache>/zusatz/<ordner>/ (Pfade darin relativ zur Werkbank-Wurzel) und
// werkbank/<sprache>/zusatz/<ordner>.md (Anleitung für den Agenten, wird nicht kopiert).
// Das Register gehört dem Nutzer: nur anlegen, wenn es fehlt; nie ersetzen, nie sichern.
const ZUSATZ = {
  brueckenbauer: {
    namen: ['brueckenbauer', 'brückenbauer', 'bridge-builder', 'bridgebuilder'],
    titel: { de: 'Brückenbauer', en: 'Bridge Builder' },
    ordner: { de: 'brueckenbauer', en: 'bridge-builder' },
    rolle: { de: 'Werkbank/Rollen/Brueckenbauer', en: 'Workbench/Roles/BridgeBuilder' },
    register: { de: 'Werkbank/Rollen/Brueckenbauer/anbindungen.md', en: 'Workbench/Roles/BridgeBuilder/connections.md' },
    befehl: { de: 'rolle brueckenbauer', en: 'role bridge-builder' },
    zweck: { de: 'baut Anbindungen an Programme (Konnektoren)', en: 'builds connections to programs (connectors)' },
  },
};

// Umzüge alter Strukturen: [von, nach] als Pfad-Präfix, für Ordner und Verweise.
const UMZUG_AUFGABEN = [['Werkbank/Aufgaben/', 'Werkbank/Workflows/']];
const UMZUG_EN = [ // EN-Werkbänke aus v3.0 nutzten die deutsche Struktur
  ['Werkbank/Rollen/Sparringpartner/', 'Workbench/Roles/SparringPartner/'],
  ['Werkbank/Regeln/werkbank.md', 'Workbench/Rules/workbench.md'],
  ['Werkbank/Regeln/', 'Workbench/Rules/'],
  ['Werkbank/Rollen/', 'Workbench/Roles/'],
  ['Werkbank/Aufgaben/', 'Workbench/Workflows/'],
  ['Werkbank/Workflows/', 'Workbench/Workflows/'],
  ['Werkbank/protokolle/', 'Workbench/logs/'],
  ['Werkbank/', 'Workbench/'],
  ['Projekte/', 'Projects/'],
];
// EN-Werkbänke mit Brückenbauer v1.x: Konnektor-Vorlage `_vorlage/` mit `KONTEXT.md`; ab 5.1 `_template/` mit
// `CONTEXT.md`. Umzug nur, solange `_template/` fehlt.
const UMZUG_VORLAGE_EN = [['Workbench/Connectors/_vorlage/', 'Workbench/Connectors/_template/']];

// ---------------------------------------------------------------- Hilfen

// Jede Ausgabe läuft über kanal(): In einer Vorabfassung nennt keine Meldung `@latest` (C17).
function abbruch(text) {
  process.stderr.write('\nholderbaum-werkbank: ' + kanal(text) + '\n\n');
  process.exit(1);
}
const aus = (t) => process.stdout.write(kanal(t) + '\n');
const ex = (p) => fs.existsSync(p);
const lies = (p) => fs.readFileSync(p, 'utf8');
// Vorabfassung (Version mit Bindestrich) liegt auf npm unter `next`, nicht `latest`.
const kanal = (t) => PKG.version.includes('-') ? t.replace(/holderbaum-werkbank@latest/g, 'holderbaum-werkbank@next') : t;
const norm = (t) => t.replace(/\r\n/g, '\n').replace(/\s+$/, '') + '\n';
const zeilenSumme = (z) => crypto.createHash('sha256').update(z.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8);
const pruefsumme = (t) => crypto.createHash('sha256').update(norm(t)).digest('hex');

function zeitstempel() {
  const t = {};
  for (const p of new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(new Date())) t[p.type] = p.value;
  return `${t.year}-${t.month}-${t.day}T${t.hour}-${t.minute}-${t.second}`;
}

// node_modules und .git: nie Teil von Sicherung, Prüfung, Budget oder Verweis-Umschreibung.
const UEBERSPRINGEN = new Set(['node_modules', '.git']);
function dateien(wurzel, rel = '') {
  const out = [];
  const dir = path.join(wurzel, rel);
  if (!ex(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { if (!UEBERSPRINGEN.has(e.name)) out.push(...dateien(wurzel, r)); } else if (e.isFile() && e.name !== '.DS_Store') out.push(r);
  }
  return out.sort();
}

function schreibe(p, inhalt) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, inhalt);
}

// Werkzeug-Dateien, die das Paket mitbringt (relativ zur Werkbank-Wurzel).
const vorlage = (sprache) => path.join(INHALT, sprache, 'vorlage');
const werkzeuge = (sprache) => dateien(vorlage(sprache));

// Zusatzrollen im Paket.
const zusatzName = (n) => Object.keys(ZUSATZ).find((k) => ZUSATZ[k].namen.includes(String(n || '').toLowerCase()));
const zusatzQuelle = (sprache, name) => path.join(INHALT, sprache, 'zusatz', ZUSATZ[name].ordner[sprache]);
const zusatzAnleitung = (sprache, name) => path.join(INHALT, sprache, 'zusatz', ZUSATZ[name].ordner[sprache] + '.md');
// Dateien einer Zusatzrolle (relativ zur Werkbank-Wurzel): Rolle, Bauwerkzeuge, Register.
function zusatzDateien(sprache, name) {
  const z = ZUSATZ[name];
  const alle = dateien(zusatzQuelle(sprache, name));
  return {
    rolle: alle.filter((r) => r.startsWith(z.rolle[sprache] + '/') && r !== z.register[sprache]),
    bau: alle.filter((r) => r.startsWith(STRUKTUR[sprache].konnektoren + '/')),
    register: alle.includes(z.register[sprache]) ? z.register[sprache] : null,
  };
}
const alleZusatz = (sprache) => Object.keys(ZUSATZ).flatMap((n) => {
  const d = zusatzDateien(sprache, n); return [...d.rolle, ...d.bau, ...(d.register ? [d.register] : [])];
});
// Zusatzrollen einer Werkbank: vorhanden, wenn der Rollen-Ordner existiert. Bauwerkzeuge nur, wenn
// der Konnektoren-Ordner existiert (das Update legt ihn nie an).
const zusatzVorhanden = (ziel, sprache) => Object.keys(ZUSATZ).filter((n) => ex(path.join(ziel, ZUSATZ[n].rolle[sprache])));
const bauDa = (ziel, sprache) => ex(path.join(ziel, STRUKTUR[sprache].konnektoren));
const zusatzQuellText = (sprache, name, rel) => lies(path.join(zusatzQuelle(sprache, name), rel));
function zusatzZiele(ziel, sprache, name) {
  const d = zusatzDateien(sprache, name);
  return [...d.rolle, ...(bauDa(ziel, sprache) ? d.bau : [])];
}
// Ort einer Datei vor dem Vorlage-Umzug: `_template/X` → `_vorlage/X`, `CONTEXT.md` → `KONTEXT.md` (wenn es
// keine `CONTEXT.md` in `_vorlage/` gibt). Der Befund läuft vor dem Umzug.
function vorUmzug(ziel, umzug, rel) {
  for (const [von, nach] of umzug) {
    if (!rel.startsWith(nach)) continue;
    const r = von + rel.slice(nach.length);
    return r === von + 'CONTEXT.md' && !ex(path.join(ziel, r)) ? von + 'KONTEXT.md' : r;
  }
  return rel;
}
// Abschnitt aus <ordner>.md: art 'rolle' („Nach `rolle …`“) oder 'update' („Nach Update der Rolle“).
function zusatzAbschnitt(sprache, name, art) {
  const p = zusatzAnleitung(sprache, name);
  if (!ex(p)) return '';
  const zeilen = norm(lies(p)).split('\n');
  const muster = art === 'rolle' ? /^#{1,6}\s+(Nach|After)\s+`(rolle|role)\b/i
    : /^#{1,6}\s+(Nach\s+(dem\s+|einem\s+)?Update|After\s+(an?\s+|the\s+)?updat)/i;
  const start = zeilen.findIndex((z) => muster.test(z));
  if (start < 0) return '';
  const ebene = zeilen[start].match(/^#+/)[0].length;
  let ende = zeilen.findIndex((z, i) => i > start && /^#+\s/.test(z) && z.match(/^#+/)[0].length <= ebene);
  if (ende < 0) ende = zeilen.length;
  return zeilen.slice(start + 1, ende).filter((z) => !/HOLDERBAUM[- ]WERKSTATT/.test(z)).join('\n').trim();
}

function vollstaendig(text) {
  const zeilen = text.split('\n').map((z) => z.trim().replace(/^<!-- (.*) -->$/, '$1')).filter(Boolean);
  return zeilen.length > 8 && MARKER.includes(zeilen[zeilen.length - 1]) &&
    zeilen.slice(0, 8).some((z) => z.includes('HOLDERBAUM-WERKSTATT ·') && z.includes(VERSION));
}

const istWerkbank = (d) => (ex(path.join(d, 'KONTEXT.md')) || ex(path.join(d, 'CONTEXT.md'))) &&
  (ex(path.join(d, 'Werkbank')) || ex(path.join(d, 'Workbench')));

// Cowork startet Terminal-Befehle im Sandbox-Home, die verbundenen Ordner
// liegen darunter in mnt/. Gesucht wird in den verbundenen Ordnern.
function werkbankSuchen(start) {
  const wurzeln = new Set([start, os.homedir()]);
  const m = start.match(/^\/sessions\/[^/]+/);
  if (m) wurzeln.add(m[0]);
  const treffer = new Set();
  for (const w of wurzeln) {
    const mnt = path.join(w, 'mnt');
    let namen = [];
    try { namen = fs.readdirSync(mnt); } catch (e) { continue; }
    for (const n of namen) {
      const d = path.join(mnt, n);
      try { if (fs.statSync(d).isDirectory() && istWerkbank(d)) treffer.add(fs.realpathSync(d)); } catch (e) { /* kein Zugriff */ }
    }
  }
  return [...treffer].sort();
}

// werkbank = true: der Befehl braucht eine bestehende Werkbank (update, pruefen).
// Ohne --dir und ohne Werkbank im aktuellen Ordner wird sie gesucht.
function zielordner(args, werkbank) {
  const i = args.indexOf('--dir');
  if (i >= 0 && args[i + 1]) {
    const ziel = path.resolve(args[i + 1]);
    if (!ex(ziel) || !fs.statSync(ziel).isDirectory()) abbruch('Ordner existiert nicht / folder does not exist: ' + ziel);
    return ziel;
  }
  const hier = process.cwd();
  // Der aktuelle Ordner zählt, sobald er Werkbank-Spuren hat (direkt nach dem
  // Einrichten fehlt die KONTEXT.md noch).
  const spuren = ['KONTEXT.md', 'CONTEXT.md', 'Werkbank', 'Workbench'].some((n) => ex(path.join(hier, n)));
  if (werkbank && !spuren) {
    const gefunden = werkbankSuchen(hier);
    if (gefunden.length === 1) {
      aus('Werkbank / workbench: ' + gefunden[0]);
      return gefunden[0];
    }
    if (gefunden.length > 1) {
      abbruch('Mehrere Werkbänke verbunden / several workbenches connected:\n' +
        gefunden.map((g) => '  ' + g).join('\n') + '\n' +
        'Den Nutzer fragen, welche gemeint ist, dann mit --dir <pfad> erneut starten.\n' +
        'Ask the user which one is meant, then run again with --dir <path>.');
    }
    abbruch('Keine Werkbank gefunden / no workbench found (' + hier + ').\n' +
      'Den Nutzer bitten, den Ordner seiner Werkbank freizugeben (Cowork: Ordner verbinden; Claude Code:\n' +
      'im Werkbank-Ordner starten), dann erneut starten — oder mit --dir <pfad>.\n' +
      'Ask the user to give access to their workbench folder (Cowork: connect the folder; Claude Code:\n' +
      'start in the workbench folder), then run again — or use --dir <path>.');
  }
  // Einrichten: im aktuellen Ordner, nie im Sandbox-Home.
  if (/^\/sessions\/[^/]+\/?$/.test(hier)) {
    abbruch('Falscher Ordner: ' + hier + ' ist das Sandbox-Verzeichnis, nicht der Ordner des Nutzers.\n' +
      'Mit cd in den verbundenen Ordner wechseln (unter ' + hier.replace(/\/$/, '') + '/mnt/…) und erneut starten.\n' +
      'Wrong folder: ' + hier + ' is the sandbox directory, not the user\'s folder.\n' +
      'Change into the connected folder with cd (under ' + hier.replace(/\/$/, '') + '/mnt/…) and run again.');
  }
  return hier;
}

function beschreibbar(ziel) {
  try { fs.accessSync(ziel, fs.constants.W_OK); } catch (e) { abbruch('Kein Schreibrecht im Ordner / no write permission in folder: ' + ziel); }
}

const vschluessel = (v) => v.replace(/^v/, '').split('.').map(Number);
function vkleiner(a, b) {
  const x = vschluessel(a); const y = vschluessel(b);
  return x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]);
}

// Paketversion, mit der die Werkbank zuletzt eingerichtet oder aktualisiert wurde (version.txt).
// Ein Update ist erst aktuell, wenn auch sie stimmt — sonst erreichen Änderungen außerhalb der
// Werkzeug-Dateien (Projektanweisung, KONTEXT-Vorgaben) bestehende Werkbänke nie.
const paketTeile = (v) => { const [k, vor] = v.split('-'); return { k: k.split('.').map(Number), vor: vor || null }; };
function paketKleiner(a, b) {
  const x = paketTeile(a); const y = paketTeile(b);
  for (let i = 0; i < 3; i++) if ((x.k[i] || 0) !== (y.k[i] || 0)) return (x.k[i] || 0) < (y.k[i] || 0);
  if (x.vor === y.vor) return false;
  if (!x.vor) return false; // Release > Vorabfassung
  if (!y.vor) return true;
  return x.vor.localeCompare(y.vor, 'en', { numeric: true }) < 0;
}
function installiertesPaket(ziel, sprache) {
  const m = /holderbaum-werkbank\s+(\S+)/.exec(ex(path.join(ziel, STRUKTUR[sprache].paket)) ? lies(path.join(ziel, STRUKTUR[sprache].paket)) : '');
  return m ? m[1] : null;
}
const paketVermerken = (ziel, sprache) => schreibe(path.join(ziel, STRUKTUR[sprache].paket), 'holderbaum-werkbank ' + PKG.version + '\n');

// Anteil eigener Zeilen: Zeilen, die in keiner je ausgelieferten Fassung stehen.
function eigenAnteil(text) {
  const zeilen = norm(text).split('\n').filter((z) => z.trim());
  if (!zeilen.length) return 0;
  return zeilen.filter((z) => !ZEILEN.has(zeilenSumme(z))).length / zeilen.length;
}
// Eine Werkzeug-Datei, die überwiegend selbst geschrieben ist, gilt als eigene Fassung und wird
// nicht ersetzt. FORMAT-Dateien sind ausgenommen: Eigenes daraus gehört nach FORMAT-lokal.md.
const EIGENE_FASSUNG = 0.5;
const istFormat = (rel) => /\/Workflows\/FORMAT[^/]*\.md$/.test(rel);
// Schutzvermerk: Eine Zeile `<!-- eigene Fassung -->` (EN `<!-- own version -->`; in Code-Dateien
// `// eigene Fassung`) in den ersten 8 Zeilen — das Paket fasst die Datei nie an, auch FORMAT-Dateien nicht.
const SCHUTZ = /^(?:<!--|\/\/|#)\s*(?:eigene Fassung|own version)\s*(?:-->)?$/i;
const geschuetzt = (text) => norm(text).split('\n').slice(0, 8).some((z) => SCHUTZ.test(z.trim()));
function eigeneFassung(ziel, rel) {
  const p = path.join(ziel, rel);
  if (!ex(p)) return false;
  const t = lies(p);
  if (geschuetzt(t)) return true;
  return !istFormat(rel) && !vollstaendig(t) && eigenAnteil(t) > EIGENE_FASSUNG;
}

// ---------------------------------------------------------------- pruefen

function pruefeWerkbank(ziel, sprache) {
  const s = STRUKTUR[sprache];
  const fehler = [];
  for (const rel of werkzeuge(sprache)) {
    const p = path.join(ziel, rel);
    if (eigeneFassung(ziel, rel)) continue;
    if (!ex(p)) fehler.push(rel + ': fehlt');
    else if (!vollstaendig(lies(p))) fehler.push(rel + ': unvollständig oder nicht ' + VERSION);
  }
  for (const d of [s.regeln, s.rollen, s.workflows, s.protokolle, s.projekte]) {
    if (!ex(path.join(ziel, d))) fehler.push(d + '/: Verzeichnis fehlt');
  }
  for (const name of zusatzVorhanden(ziel, sprache)) fehler.push(...pruefeZusatz(ziel, sprache, name));
  return fehler;
}

// Zusatzrolle: Markdown mit Versionszeile wie Werkzeuge; alles andere (Code, JSON, Vorlage) per
// Prüfsumme gegen die Paketquelle. Eigene Fassungen zählen nicht.
function pruefeZusatz(ziel, sprache, name, nur) {
  const fehler = [];
  const rolle = ZUSATZ[name].rolle[sprache] + '/';
  const rolleEigen = eigeneFassung(ziel, rolle + 'SYSTEM.md'); // eigene Rolle: ihre Begleitdateien zählen nicht
  for (const rel of zusatzZiele(ziel, sprache, name)) {
    if (nur && !nur.includes(rel)) continue;
    const p = path.join(ziel, rel);
    if (eigeneFassung(ziel, rel) || (rolleEigen && rel.startsWith(rolle))) continue;
    if (!ex(p)) { fehler.push(rel + ': fehlt'); continue; }
    const quelle = zusatzQuellText(sprache, name, rel);
    const ok = vollstaendig(quelle) ? vollstaendig(lies(p)) : pruefsumme(lies(p)) === pruefsumme(quelle);
    if (!ok) fehler.push(rel + ': unvollständig oder nicht ' + VERSION);
  }
  return fehler;
}

// Kontext-Budget: Zeichen je Datei des Nutzers (Werkzeug-Dateien ausgenommen).
const BUDGET = { kontext: 10000, projekt: 6000, regel: 6000, rolle: 12000, workflow: 15000 };

function budget(ziel, sprache) {
  const s = STRUKTUR[sprache];
  const eigen = new Set([...werkzeuge(sprache), ...alleZusatz(sprache)]); // Zusatzrollen zählen wie Werkzeuge
  const zeichen = (rel) => [...lies(path.join(ziel, rel))].length;
  const pruefe = [];
  if (ex(path.join(ziel, s.kontext))) pruefe.push([s.kontext, BUDGET.kontext]);
  for (const rel of dateien(ziel)) {
    if (eigen.has(rel) || !rel.endsWith('.md')) continue;
    const teile = rel.split('/');
    if (rel.startsWith(s.projekte + '/') && teile.length === 3 && teile[2] === s.kontext) pruefe.push([rel, BUDGET.projekt]);
    else if (rel.startsWith(s.regeln + '/') && teile.length === 3) pruefe.push([rel, BUDGET.regel]);
    else if (rel.startsWith(s.rollen + '/') && teile[teile.length - 1] === 'SYSTEM.md') pruefe.push([rel, BUDGET.rolle]);
    else if (rel.startsWith(s.workflows + '/') && teile.length === 3) pruefe.push([rel, BUDGET.workflow]);
  }
  return pruefe.map(([rel, grenze]) => ({ rel, n: zeichen(rel), grenze })).filter((x) => x.n > x.grenze);
}

function budgetText(ueber, sprache) {
  if (!ueber.length) return sprache === 'en' ? 'Context budget: all files within the guide values.' : 'Kontext-Budget: alle Dateien im Richtwert.';
  return (sprache === 'en' ? 'Over the guide value (for information, characters / guide value):\n' : 'Über dem Richtwert (zur Information, Zeichen / Richtwert):\n') +
    ueber.map((x) => '  ' + x.rel + ': ' + x.n + ' / ' + x.grenze).join('\n');
}

function befehlPruefen(args) {
  const ziel = zielordner(args, true);
  const sprache = args.includes('--en') || ex(path.join(ziel, 'Workbench')) ? 'en' : 'de';
  const fehler = pruefeWerkbank(ziel, sprache);
  if (fehler.length) abbruch((sprache === 'en' ? 'Tools incomplete:\n  ' : 'Werkzeuge nicht vollständig:\n  ') + fehler.join('\n  '));
  aus((sprache === 'en' ? 'Tools complete (' : 'Werkzeuge vollständig (') + VERSION + ', ' + werkzeuge(sprache).length + ')');
  const eigen = [...werkzeuge(sprache), ...zusatzVorhanden(ziel, sprache).flatMap((n) => zusatzZiele(ziel, sprache, n))]
    .filter((rel) => eigeneFassung(ziel, rel));
  for (const name of zusatzVorhanden(ziel, sprache)) {
    aus(ZUSATZ[name].titel[sprache] + ': ' + (sprache === 'en' ? 'present' : 'vorhanden') +
      (bauDa(ziel, sprache) ? '' : (sprache === 'en' ? ' (build tools not found: ' : ' (Bauwerkzeuge nicht gefunden: ') + STRUKTUR[sprache].konnektoren + '/)'));
  }
  if (eigen.length) aus((sprache === 'en' ? 'Own versions (kept): ' : 'Eigene Fassungen (bleiben): ') + eigen.join(', '));
  aus(budgetText(budget(ziel, sprache), sprache));
}

// ---------------------------------------------------------------- einrichten

function befehlEinrichten(args) {
  const sprache = args.includes('--en') ? 'en' : 'de';
  const s = STRUKTUR[sprache];
  const ziel = zielordner(args);
  beschreibbar(ziel);
  for (const k of ['KONTEXT.md', 'CONTEXT.md']) {
    if (ex(path.join(ziel, k))) {
      const b = befund(ziel, args);
      abbruch(TEXTE[b.sprache].schonDa(k, b.aktuell));
    }
  }
  for (const d of [s.regeln, s.rollen, s.workflows, s.protokolle, s.projekte, ...s.quellen]) {
    fs.mkdirSync(path.join(ziel, d), { recursive: true });
  }
  const uebersprungen = [];
  for (const rel of werkzeuge(sprache)) {
    const p = path.join(ziel, rel);
    if (ex(p)) { uebersprungen.push(rel); continue; }
    schreibe(p, lies(path.join(vorlage(sprache), rel)));
  }
  const fehler = pruefeWerkbank(ziel, sprache).filter((f) => !uebersprungen.some((u) => f.startsWith(u)));
  if (fehler.length) {
    abbruch(sprache === 'en' ? 'Tools incomplete:\n  ' + fehler.join('\n  ') + '\nRun the package again.'
      : 'Werkzeuge unvollständig:\n  ' + fehler.join('\n  ') + '\nPaket erneut ausführen.');
  }
  paketVermerken(ziel, sprache);

  // Lauf-Ordner außerhalb der Werkbank — verschwindet mit der Sandbox.
  const stempel = zeitstempel();
  fs.mkdirSync(path.join(os.tmpdir(), 'holderbaum-werkbank'), { recursive: true });
  const lauf = fs.mkdtempSync(path.join(os.tmpdir(), 'holderbaum-werkbank', s.setup + '-' + stempel + '-'));
  fs.mkdirSync(path.join(lauf, s.kladde), { recursive: true });
  const setup = path.join(lauf, 'SETUP.md');
  schreibe(setup, kanal(lies(path.join(INHALT, sprache, 'SETUP.md'))));
  fs.copyFileSync(path.join(INHALT, sprache, s.vorlage), path.join(lauf, s.vorlage));
  schreibe(path.join(lauf, s.laufMd),
    '# ' + s.setup + '-' + stempel + '\n\n' +
    '- holderbaum-werkbank ' + PKG.version + ' · ' + ziel + '\n' +
    '- 1–2 ' + stempel + ': ' + werkzeuge(sprache).length + ' tools' +
    (uebersprungen.length ? '; kept: ' + uebersprungen.join(', ') : '') + '\n');

  if (sprache === 'en') {
    aus('Workbench scaffold created in: ' + ziel);
    aus('holderbaum-werkbank ' + PKG.version + ' · tools ' + VERSION + ' complete');
    if (uebersprungen.length) aus('Existing, not overwritten: ' + uebersprungen.join(', '));
    aus('\nNEXT STEP FOR THE AGENT:\nRead ' + setup + ' completely with the Read tool and follow it from STEP 3.');
  } else {
    aus('Werkbank-Gerüst angelegt in: ' + ziel);
    aus('holderbaum-werkbank ' + PKG.version + ' · Werkzeuge ' + VERSION + ' vollständig');
    if (uebersprungen.length) aus('Vorhanden, nicht überschrieben: ' + uebersprungen.join(', '));
    aus('\nNÄCHSTER SCHRITT FÜR DEN AGENTEN:\nLies ' + setup + ' vollständig mit dem Read-Tool und folge der Anleitung ab SCHRITT 3.');
  }
}

// ---------------------------------------------------------------- update: Befund

// Pfade, an denen eine Werkbank ihre Version verrät (alte und neue Werkzeuge).
const ALTE_WERKZEUGE = [
  'Werkbank/Regeln/werkbank.md', 'Werkbank/Rollen/Sparringpartner/SYSTEM.md',
  'Werkbank/Workflows/FORMAT.md', 'Werkbank/Aufgaben/FORMAT.md',
  'Workbench/Rules/workbench.md', 'Workbench/Roles/SparringPartner/SYSTEM.md', 'Workbench/Workflows/FORMAT.md',
];

function befund(ziel, args) {
  const kontextName = ex(path.join(ziel, 'CONTEXT.md')) ? 'CONTEXT.md'
    : ex(path.join(ziel, 'KONTEXT.md')) ? 'KONTEXT.md' : null;
  if (!kontextName) {
    abbruch('Keine Werkbank in ' + ziel + ' (weder KONTEXT.md noch CONTEXT.md).\n' +
      'Update im Wurzelverzeichnis der Werkbank starten. Neu einrichten: npx holderbaum-werkbank@latest\n' +
      'No workbench in ' + ziel + ' (neither KONTEXT.md nor CONTEXT.md).\n' +
      'Start the update in the workbench root folder. New setup: npx holderbaum-werkbank@latest --en');
  }
  const kontext = lies(path.join(ziel, kontextName));
  const gefunden = []; // { rel, version, sprache } oder { rel, geaendert: true }
  for (const rel of [...new Set([...ALTE_WERKZEUGE, ...werkzeuge('de'), ...werkzeuge('en')])]) {
    const p = path.join(ziel, rel);
    if (!ex(p)) continue;
    const t = BEKANNT[pruefsumme(lies(p))];
    gefunden.push(t ? { rel, versionen: t.versionen, sprache: t.sprache } : { rel, geaendert: true });
  }
  const bekannt = gefunden.filter((g) => g.versionen);
  const m = kontext.match(/(?:Bauanleitung|build guide|Werkbank-Version|Workbench version)\s+v(\d+\.\d+)/i);
  const laut = m ? 'v' + m[1] : null;
  let version = 'unbekannt';
  let herkunft = 'nicht bestimmbar';
  if (bekannt.length) {
    // Schnittmenge der Versionen, in denen jede gefundene Datei so ausgeliefert wurde.
    let menge = bekannt[0].versionen;
    for (const g of bekannt) menge = menge.filter((v) => g.versionen.includes(v));
    const sortiert = (l) => [...l].sort((x, y) => (vkleiner(x, y) ? -1 : 1));
    if (menge.length) {
      version = laut && menge.includes(laut) ? laut : sortiert(menge)[0];
      herkunft = 'Prüfsummen der Werkzeug-Dateien';
    } else { // gemischter Stand, z. B. nur einzelne Dateien aktualisiert
      version = sortiert(bekannt.map((g) => sortiert(g.versionen)[0]))[0];
      herkunft = 'Prüfsummen, gemischter Stand — älteste Datei zählt';
    }
  } else if (laut) {
    version = laut;
    herkunft = 'Bootstrap-Block (Werkzeug-Dateien verändert)';
  }
  let sprache = ex(path.join(ziel, 'Workbench')) || kontextName === 'CONTEXT.md' ||
    bekannt.some((g) => g.sprache === 'en') || /^> Bootstrap info:/m.test(kontext) ? 'en' : 'de';
  if (args.includes('--en')) sprache = 'en';
  if (args.includes('--de')) sprache = 'de';

  let umzug = [];
  if (sprache === 'en' && ex(path.join(ziel, 'Werkbank'))) umzug = UMZUG_EN;
  else if (ex(path.join(ziel, 'Werkbank/Aufgaben'))) umzug = UMZUG_AUFGABEN;
  const umzugVorlage = sprache === 'en' && UMZUG_VORLAGE_EN.every(([von, nach]) => ex(path.join(ziel, von)) && !ex(path.join(ziel, nach)))
    ? UMZUG_VORLAGE_EN : [];

  const eigen = werkzeuge(sprache).filter((rel) => eigeneFassung(ziel, rel));
  // Eigene Fassung: Anteil eigener Zeilen in Prozent (mindestens 1) oder 'vermerk' (Schutzvermerk).
  for (const g of gefunden) {
    if (!eigen.includes(g.rel)) continue;
    const text = lies(path.join(ziel, g.rel));
    g.eigen = geschuetzt(text) ? 'vermerk' : Math.max(1, Math.round(eigenAnteil(text) * 100));
  }
  const paket = installiertesPaket(ziel, sprache);
  const zusatz = zusatzVorhanden(ziel, sprache).map((name) => zusatzBefund(ziel, sprache, name, umzugVorlage));
  const aktuell = umzug.length === 0 && umzugVorlage.length === 0 && paket !== null && !paketKleiner(paket, PKG.version) && werkzeuge(sprache).every((rel) => {
    const p = path.join(ziel, rel);
    return eigen.includes(rel) || (ex(p) && norm(lies(p)) === norm(lies(path.join(vorlage(sprache), rel))));
  }) && zusatz.every((z) => z.aktuell);
  // Gewachsene Werkbank: KONTEXT nur ergänzen, nicht umbauen. Die Werkbank-Regel zählt an ihrem Ort nach dem
  // Struktur-Umzug (EN v3.0: `Werkbank/Regeln/werkbank.md` → `Workbench/Rules/workbench.md`, C11).
  const regel = sprache === 'en' ? 'Workbench/Rules/workbench.md' : 'Werkbank/Regeln/werkbank.md';
  const regelDa = ex(path.join(ziel, regel)) || (umzug === UMZUG_EN && ex(path.join(ziel, 'Werkbank/Regeln/werkbank.md')));
  const gewachsen = [...kontext].length > BUDGET.kontext || eigen.length > 0 || !regelDa;
  return { ziel, kontextName, version, herkunft, sprache, gefunden, umzug, umzugVorlage, aktuell, eigen, gewachsen, paket, zusatz, regel, regelFehlt: !regelDa };
}

// Befund einer vorhandenen Zusatzrolle: welche Dateien aktuell, ausgeliefert (v1.x), verändert oder
// eigene Fassung sind, und welche Version die Rolle hat (Prüfsumme der SYSTEM.md, sonst Kopfzeile).
// umzug: anstehender Vorlage-Umzug — Dateien werden an ihrem heutigen Ort (g.ort) gelesen.
function zusatzBefund(ziel, sprache, name, umzug = []) {
  const z = ZUSATZ[name];
  const bau = bauDa(ziel, sprache);
  const ziele = zusatzZiele(ziel, sprache, name);
  const gefunden = [];
  const eigen = [];
  for (const rel of ziele) {
    const ort = vorUmzug(ziel, umzug, rel);
    const p = path.join(ziel, ort);
    if (!ex(p)) continue;
    const text = lies(p);
    const g = { rel, ort };
    if (norm(text) === norm(zusatzQuellText(sprache, name, rel))) g.aktuell = true;
    else if (BEKANNT[pruefsumme(text)]) g.versionen = BEKANNT[pruefsumme(text)].versionen;
    else g.geaendert = true;
    if (!g.aktuell && eigeneFassung(ziel, ort)) { g.eigen = geschuetzt(text) ? 'vermerk' : Math.max(1, Math.round(eigenAnteil(text) * 100)); eigen.push(rel); }
    gefunden.push(g);
  }
  const sys = z.rolle[sprache] + '/SYSTEM.md';
  const gs = gefunden.find((g) => g.rel === sys);
  let version = null;
  if (gs && gs.aktuell) version = VERSION;
  else if (gs && gs.versionen) version = [...gs.versionen].sort((a, b) => (vkleiner(a, b) ? -1 : 1)).pop();
  else if (ex(path.join(ziel, sys))) {
    const m = norm(lies(path.join(ziel, sys))).split('\n').slice(0, 8).join('\n').match(/\((v\d+\.\d+)\)|· (v\d+\.\d+)\b/);
    if (m) version = m[1] || m[2];
  }
  // Eigene Fassung der Rolle (SYSTEM.md): Die Rolle bleibt als Ganzes, wie sie ist — keine Begleitdatei wird
  // ersetzt oder neu daneben gelegt (die eigene SYSTEM.md lädt sie nicht); neue Fassungen nur zur Ansicht unter neu/.
  const rolleEigen = eigen.includes(sys);
  const bleibt = (rel) => eigen.includes(rel) || (rolleEigen && rel.startsWith(z.rolle[sprache] + '/'));
  const aktuell = umzug.length === 0 && ziele.every((rel) => bleibt(rel) || (gefunden.find((g) => g.rel === rel) || {}).aktuell);
  const ersetzt = ziele.filter((rel) => !bleibt(rel) && !(gefunden.find((g) => g.rel === rel) || {}).aktuell);
  return { name, version, bau, ziele, gefunden, eigen, aktuell, ersetzt, rolleEigen, bleibt,
    rolleErsetzt: ersetzt.some((r) => r.startsWith(z.rolle[sprache] + '/')) };
}

function zusatzText(z, sprache) {
  const en = sprache === 'en';
  const titel = ZUSATZ[z.name].titel[sprache];
  const unbekannt = en ? 'unknown' : 'unbekannt';
  const zeilen = [];
  if (z.rolleEigen) zeilen.push(titel + ': ' + (z.version || unbekannt) + (en ? ', own version stays, nothing changed' : ', eigene Fassung bleibt, nichts geändert'));
  else if (z.aktuell) zeilen.push(titel + ': ' + VERSION + (en ? ' (up to date)' : ' (aktuell)'));
  else if (z.rolleErsetzt) zeilen.push(titel + ': ' + (z.version || unbekannt) + ' → ' + VERSION);
  else zeilen.push(titel + ': ' + (z.version || unbekannt) + (en ? ', role not replaced' : ', Rolle nicht ersetzt'));
  if (z.eigen.length) {
    zeilen.push(titel + (en ? ', own versions, kept: ' : ', eigene Fassungen, bleiben: ') + z.gefunden.filter((g) => g.eigen)
      .map((g) => g.rel + ' (' + (g.eigen === 'vermerk' ? (en ? 'marked' : 'Vermerk') : g.eigen + ' %') + ')').join(', '));
  }
  const geaendert = z.gefunden.filter((g) => g.geaendert && !g.eigen).map((g) => g.rel);
  if (geaendert.length) zeilen.push(titel + (en ? ', files with own changes: ' : ', Dateien mit eigenen Änderungen: ') + geaendert.join(', '));
  if (!z.bau) {
    zeilen.push(titel + (en ? ': build tools not found (' : ': Bauwerkzeuge nicht gefunden (') + STRUKTUR[sprache].konnektoren +
      (en ? '/ missing) — nothing created' : '/ fehlt) — nichts angelegt'));
  }
  return zeilen;
}

function befundText(b) {
  const s = STRUKTUR[b.sprache];
  const en = b.sprache === 'en';
  const herkunft = en ? { 'Prüfsummen der Werkzeug-Dateien': 'checksums of the tool files',
    'Prüfsummen, gemischter Stand — älteste Datei zählt': 'checksums, mixed state — oldest file counts',
    'Bootstrap-Block (Werkzeug-Dateien verändert)': 'bootstrap block (tool files changed)',
    'nicht bestimmbar': 'not determinable' }[b.herkunft] : b.herkunft;
  const z = [];
  z.push((en ? 'Workbench: ' : 'Werkbank: ') + b.ziel);
  z.push((en ? 'Installed version: ' : 'Installierte Version: ') + (en && b.version === 'unbekannt' ? 'unknown' : b.version) +
    (en ? ' (determined from ' : ' (bestimmt über ') + herkunft + ')');
  z.push((en ? 'Installed package: ' : 'Installiertes Paket: ') + (b.paket || (en ? 'not recorded (before 5.0.3)' : 'nicht vermerkt (vor 5.0.3)')));
  z.push((en ? 'New version: ' : 'Neue Version: ') + VERSION + ' (holderbaum-werkbank ' + PKG.version + ', ' + b.sprache + ')');
  const geaendert = b.gefunden.filter((g) => g.geaendert);
  const angepasst = geaendert.filter((g) => !g.eigen);
  if (angepasst.length) z.push((en ? 'Tool files with own changes: ' : 'Werkzeug-Dateien mit eigenen Änderungen: ') + angepasst.map((g) => g.rel).join(', '));
  const eigen = geaendert.filter((g) => g.eigen);
  const anteil = (g) => (g.eigen === 'vermerk' ? (en ? 'marked' : 'Vermerk') : g.eigen + ' %');
  if (eigen.length) z.push((en ? 'Own versions, kept: ' : 'Eigene Fassungen, bleiben: ') + eigen.map((g) => g.rel + ' (' + anteil(g) + ')').join(', '));
  if (b.gewachsen) z.push(en ? 'CONTEXT.md: grown workbench — only add, don\'t restructure' : 'KONTEXT.md: gewachsene Werkbank — nur ergänzen, nicht umbauen');
  if (b.umzug === UMZUG_EN) z.push((en ? 'Structure move: ' : 'Struktur-Umzug: ') + 'Werkbank/ → Workbench/, Projekte/ → Projects/, KONTEXT.md → CONTEXT.md');
  if (b.umzug === UMZUG_AUFGABEN) z.push('Struktur-Umzug: Werkbank/Aufgaben/ → Werkbank/Workflows/');
  if (b.umzugVorlage.length) z.push('Structure move: Workbench/Connectors/_vorlage/ → Workbench/Connectors/_template/, KONTEXT.md → CONTEXT.md');
  for (const zu of b.zusatz) z.push(...zusatzText(zu, b.sprache));
  z.push((en ? 'Replaced or new: ' : 'Ersetzt bzw. neu: ') + [...werkzeuge(b.sprache).filter((r) => !b.eigen.includes(r)),
    ...b.zusatz.flatMap((zu) => zu.ersetzt)].join(', '));
  z.push((en ? 'Backup (tool files, ' + b.kontextName + '): ' : 'Sicherung (Werkzeug-Dateien, ' + b.kontextName + '): ') + s.protokolle + '/' + s.update + '-' + (en ? '<timestamp>' : '<Zeitstempel>') + '/alt/');
  return z.join('\n');
}

// Ordner oder Datei verschieben, ohne zu überschreiben. Konflikte werden gesammelt.
function verschiebe(ziel, von, nach, konflikte) {
  const a = path.join(ziel, von);
  const b = path.join(ziel, nach);
  if (!ex(a)) return;
  if (a !== b && a.toLowerCase() === b.toLowerCase()) { // nur Groß-/Kleinschreibung (macOS)
    fs.renameSync(a, a + '.umzug'); fs.renameSync(a + '.umzug', b); return;
  }
  if (!ex(b)) { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.renameSync(a, b); return; }
  if (fs.statSync(a).isFile()) { konflikte.push(von + ' → ' + nach); return; }
  for (const e of fs.readdirSync(a)) verschiebe(ziel, path.join(von, e), path.join(nach, e), konflikte);
  try { if (fs.readdirSync(a).length === 0) fs.rmdirSync(a); } catch (e) { /* leerer Ordner bleibt */ }
}

// Markdown-Dateien des Nutzers, in denen Verweise umgeschrieben werden (ohne Lauf-Ordner und Quellen).
const verweisDateien = (ziel, s) => dateien(ziel).filter((rel) => rel.endsWith('.md') && ![s.protokolle + '/', 'Quellen/', 'Sources/'].some((x) => rel.startsWith(x)));
// Verweise in den Markdown-Dateien des Nutzers auf die neuen Pfade umschreiben.
function verweiseUmschreiben(ziel, umzug, s) {
  let anzahl = 0;
  for (const rel of verweisDateien(ziel, s)) {
    const p = path.join(ziel, rel);
    const alt = lies(p);
    let neu = alt;
    for (const [von, nach] of umzug) neu = neu.split(von).join(nach);
    neu = baumUmschreiben(neu, umzug);
    if (umzug === UMZUG_EN) neu = neu.replace(/KONTEXT\.md/g, 'CONTEXT.md');
    if (neu !== alt) { fs.writeFileSync(p, neu); anzahl++; }
  }
  return anzahl;
}

// Verzeichnisbäume in Codeblöcken (``` oder 4 Leerzeichen eingerückt): Dort steht ein Ordner ohne seinen
// Elternpfad (`  Regeln/`). Der erste Name einer Zeile wird umbenannt, wenn er der letzte Teil eines umgezogenen
// Ordners ist; die Spalte danach bleibt, wo Platz ist (C11).
function baumUmschreiben(text, umzug) {
  const namen = umzug.filter(([von]) => von.endsWith('/'))
    .map(([von, nach]) => [path.posix.basename(von), path.posix.basename(nach)]).filter(([a, b]) => a !== b);
  if (!namen.length) return text;
  let zaun = false;
  return text.split('\n').map((zeile) => {
    if (/^\s*(```|~~~)/.test(zeile)) { zaun = !zaun; return zeile; }
    if (!zaun && !/^( {4}|\t)/.test(zeile)) return zeile;
    for (const [a, b] of namen) {
      const m = zeile.match(new RegExp('^([\\s│├└─|`*+-]*)' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/( *)'));
      if (!m) continue;
      const luecke = m[2].length ? ' '.repeat(Math.max(1, m[2].length - (b.length - a.length))) : '';
      return m[1] + b + '/' + luecke + zeile.slice(m[0].length);
    }
    return zeile;
  }).join('\n');
}

// Dateien, die ein Update sichert bzw. zurückholt: alles außer Lauf-Ordnern und Quellen.
function sicherbar(ziel) {
  const aus = ['Werkbank/protokolle/', 'Workbench/logs/', 'Quellen/', 'Sources/'];
  return dateien(ziel).filter((r) => !aus.some((a) => r.startsWith(a)));
}

// ---------------------------------------------------------------- update: Rückgängig

function befehlRueckgaengig(args) {
  const ziel = zielordner(args, true);
  const en = ex(path.join(ziel, 'Workbench')) && !ex(path.join(ziel, 'Werkbank/protokolle'));
  const laeufe = [];
  for (const p of ['Werkbank/protokolle', 'Workbench/logs']) {
    if (!ex(path.join(ziel, p))) continue;
    for (const d of fs.readdirSync(path.join(ziel, p))) {
      if (/^(werkbank|workbench)-update-/.test(d) && ex(path.join(ziel, p, d, 'alt'))) laeufe.push(path.join(p, d));
    }
  }
  if (!laeufe.length) abbruch(en ? 'No update to undo (no backup found).' : 'Kein Update zum Rückgängigmachen (keine Sicherung gefunden).');
  laeufe.sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
  const lauf = laeufe[laeufe.length - 1];
  const alt = path.join(ziel, lauf, 'alt');
  const gesichert = new Set(dateien(alt));
  const liste = ['vorher.txt', 'before.txt'].map((n) => path.join(ziel, lauf, n)).find(ex) || path.join(ziel, lauf, 'vorher.txt');
  const vorherZeilen = ex(liste) ? lies(liste).split(/\r?\n/).filter(Boolean) : [...gesichert];
  const vorher = new Set(vorherZeilen.filter((z) => !z.endsWith('/')));
  // Ordner, die vor dem Update da waren (auch leere), bleiben; ältere Listen ohne Ordner: Projekte/ schützen.
  const vorherOrdner = new Set(vorherZeilen.filter((z) => z.endsWith('/')).map((z) => z.slice(0, -1)));
  for (const p of ['Projekte', 'Projects']) if (ex(path.join(ziel, p)) && !vorherZeilen.some((z) => z.endsWith('/'))) vorherOrdner.add(p);
  // Gelöscht wird nur, was das Update selbst angelegt hat (neu.txt). Ältere Sicherungen ohne Liste:
  // nur Werkzeug-Dateien und der Paketvermerk. Alles andere, was seit dem Update entstanden ist, bleibt.
  const neuListe = ['neu.txt', 'new.txt'].map((n) => path.join(ziel, lauf, n)).find(ex);
  const sprache = en ? 'en' : 'de';
  const vomUpdate = new Set(neuListe ? lies(neuListe).split(/\r?\n/).filter(Boolean)
    : [...werkzeuge(sprache), STRUKTUR[sprache].paket]);
  const nichtGeloescht = [];
  const geblieben = [];
  for (const rel of sicherbar(ziel)) {
    if (vorher.has(rel)) continue;
    if (!vomUpdate.has(rel)) { geblieben.push(rel); continue; }
    try { fs.unlinkSync(path.join(ziel, rel)); } catch (e) { nichtGeloescht.push(rel); }
  }
  for (const rel of gesichert) {
    fs.mkdirSync(path.dirname(path.join(ziel, rel)), { recursive: true });
    fs.copyFileSync(path.join(alt, rel), path.join(ziel, rel));
  }
  // leere Ordner aufräumen (von unten nach oben), Fehler ignorieren
  const ordner = (dir, rel = '') => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (/^(Werkbank\/protokolle|Workbench\/logs|Quellen|Sources)/.test(r) || UEBERSPRINGEN.has(e.name)) continue;
      ordner(dir, r);
      try { if (!vorherOrdner.has(r) && !fs.readdirSync(path.join(dir, r)).length) fs.rmdirSync(path.join(dir, r)); } catch (x) { /* bleibt */ }
    }
  };
  ordner(ziel);
  schreibe(path.join(ziel, lauf, en ? 'undo.md' : 'rueckgaengig.md'), '# ' + zeitstempel() + '\n\n' + gesichert.size +
    (en ? ' files restored.\n' : ' Dateien zurückgeholt.\n') +
    (nichtGeloescht.length ? (en ? 'Not deleted: ' : 'Nicht gelöscht: ') + nichtGeloescht.join(', ') + '\n' : '') +
    (geblieben.length ? (en ? 'Kept (created after the update): ' : 'Geblieben (seit dem Update entstanden): ') + geblieben.join(', ') + '\n' : ''));
  aus((en ? 'Update undone: ' : 'Update rückgängig gemacht: ') + gesichert.size + (en ? ' files restored from ' : ' Dateien zurückgeholt aus ') + lauf + '/alt/.');
  if (nichtGeloescht.length) {
    aus((en ? 'Could not delete (no permission) — remove by hand: ' : 'Nicht löschbar (keine Berechtigung) — von Hand entfernen: ') + nichtGeloescht.join(', '));
  }
  if (geblieben.length) {
    aus((en ? 'Created after the update, kept: ' : 'Seit dem Update entstanden, bleiben: ') + geblieben.join(', '));
  }
}

// ---------------------------------------------------------------- update: Ausführen

function befehlUpdate(args) {
  const ziel = zielordner(args, true);
  const b = befund(ziel, args);
  const s = STRUKTUR[b.sprache];
  const t = TEXTE[b.sprache];

  if (b.aktuell) return aus(t.aktuell);
  if (b.version !== 'unbekannt' && vkleiner(VERSION, b.version)) {
    abbruch(b.sprache === 'en' ? 'The workbench (' + b.version + ') is newer than this package (' + VERSION + '). Use npx holderbaum-werkbank@latest.'
      : 'Die Werkbank (' + b.version + ') ist neuer als dieses Paket (' + VERSION + '). npx holderbaum-werkbank@latest verwenden.');
  }
  if (args.includes('--pruefen') || args.includes('--check')) {
    return aus(befundText(b) + '\n\n' + t.nurGeprueft);
  }
  beschreibbar(ziel);

  const stempel = zeitstempel();
  const laufRel = s.protokolle + '/' + s.update + '-' + stempel;
  const lauf = path.join(ziel, laufRel);

  // 1. Sicherung aller vorhandenen Werkzeug-Dateien.
  // Grundlage für --rueckgaengig: Liste aller Dateien vorher (vorher.txt) und Kopien dessen, was das
  // Update anfasst — Werkzeuge und KONTEXT; bei einem Struktur-Umzug alle Dateien (alte, kleine Werkbänke).
  const vorherListe = sicherbar(ziel);
  const ordnerListe = (dir, rel = '') => fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).filter((e) => e.isDirectory() && !UEBERSPRINGEN.has(e.name))
    .flatMap((e) => { const r = rel ? rel + '/' + e.name : e.name; return /^(Werkbank\/protokolle|Workbench\/logs)/.test(r) ? [] : [r + '/', ...ordnerListe(dir, r)]; });
  schreibe(path.join(lauf, b.sprache === 'en' ? 'before.txt' : 'vorher.txt'), [...vorherListe, ...ordnerListe(ziel)].join('\n') + '\n');
  // Vorlage-Umzug (EN): die ganze alte Vorlage und jede Markdown-Datei mit einem Verweis darauf.
  const vorlageSichern = b.umzugVorlage.flatMap(([von]) => [...vorherListe.filter((r) => r.startsWith(von)),
    ...verweisDateien(ziel, s).filter((r) => lies(path.join(ziel, r)).includes(von))]);
  const zuSichern = b.umzug.length ? vorherListe
    : [...new Set([...b.gefunden.map((g) => g.rel), b.kontextName, ...werkzeuge(b.sprache), s.paket,
      ...b.zusatz.flatMap((z) => z.ziele), ...vorlageSichern])].filter((r) => ex(path.join(ziel, r)));
  for (const rel of zuSichern) {
    fs.mkdirSync(path.dirname(path.join(lauf, 'alt', rel)), { recursive: true });
    fs.copyFileSync(path.join(ziel, rel), path.join(lauf, 'alt', rel));
  }
  // Eigene Zeilen in veränderten Werkzeug-Dateien: alles, was in keiner ausgelieferten Fassung steht.
  const eigeneZeilen = [];
  // Zusatzrollen: nur Markdown-Dateien — eigene Zeilen in Code oder JSON werden nicht zur Regel.
  const zusatzGeaendert = b.zusatz.flatMap((z) => z.gefunden.filter((g) => g.geaendert && !g.eigen && g.rel.endsWith('.md')));
  for (const g of [...b.gefunden.filter((x) => x.geaendert && !x.eigen), ...zusatzGeaendert]) {
    const zeilen = norm(lies(path.join(ziel, g.ort || g.rel))).split('\n');
    const eigen = zeilen.map((z, i) => [i + 1, z]).filter(([, z]) => z.trim() && !ZEILEN.has(zeilenSumme(z)));
    if (!eigen.length) continue;
    const rel = 'eigene-zeilen/' + g.rel;
    schreibe(path.join(lauf, rel), eigen.map(([n, z]) => n + ': ' + z).join('\n') + '\n');
    eigeneZeilen.push(laufRel + '/' + rel);
  }

  // 2. Struktur-Umzug und Verweise.
  const konflikte = [];
  let umgeschrieben = 0;
  if (b.umzug === UMZUG_EN) {
    for (const [von, nach] of [['Werkbank/Regeln/werkbank.md', 'Werkbank/Regeln/workbench.md'],
      ['Werkbank/Rollen/Sparringpartner', 'Werkbank/Rollen/SparringPartner'], ['Werkbank/Regeln', 'Workbench/Rules'],
      ['Werkbank/Rollen', 'Workbench/Roles'], ['Werkbank/Aufgaben', 'Workbench/Workflows'],
      ['Werkbank/Workflows', 'Workbench/Workflows'], ['Werkbank/protokolle', 'Workbench/logs'],
      ['Werkbank', 'Workbench'], ['Projekte', 'Projects']]) verschiebe(ziel, von, nach, konflikte);
    for (const rel of dateien(ziel).filter((r) => path.basename(r) === 'KONTEXT.md' && !r.startsWith(s.protokolle))) {
      verschiebe(ziel, rel, path.join(path.dirname(rel), 'CONTEXT.md'), konflikte);
    }
  } else if (b.umzug === UMZUG_AUFGABEN) {
    verschiebe(ziel, 'Werkbank/Aufgaben', 'Werkbank/Workflows', konflikte);
  }
  if (b.umzug.length) umgeschrieben = verweiseUmschreiben(ziel, b.umzug, s);
  for (const [von, nach] of b.umzugVorlage) {
    verschiebe(ziel, von.slice(0, -1), nach.slice(0, -1), konflikte);
    if (ex(path.join(ziel, nach + 'KONTEXT.md')) && !ex(path.join(ziel, nach + 'CONTEXT.md'))) verschiebe(ziel, nach + 'KONTEXT.md', nach + 'CONTEXT.md', konflikte);
  }
  if (b.umzugVorlage.length) umgeschrieben += verweiseUmschreiben(ziel, b.umzugVorlage, s);
  const umgezogen = b.umzug.length > 0 || b.umzugVorlage.length > 0;
  const regelFehlt = !ex(path.join(ziel, b.regel)); // erst nach dem Umzug (C11)

  // 3. Verzeichnisse und Werkzeuge.
  for (const d of [s.regeln, s.rollen, s.workflows, s.protokolle, s.projekte]) fs.mkdirSync(path.join(ziel, d), { recursive: true });
  for (const rel of werkzeuge(b.sprache)) {
    const neu = lies(path.join(vorlage(b.sprache), rel));
    if (b.eigen.includes(rel)) schreibe(path.join(lauf, 'neu', rel), neu); // nur zur Ansicht
    else schreibe(path.join(ziel, rel), neu);
  }
  // 3b. Zusatzrollen: nur, wo der Rollen-Ordner existiert; Bauwerkzeuge nur mit Konnektoren-Ordner.
  // Register (anbindungen.md) und Konnektor-Ordner bleiben unberührt; alte build-bundle.sh bleibt liegen.
  for (const z of b.zusatz) {
    for (const rel of z.ziele) {
      const neu = zusatzQuellText(b.sprache, z.name, rel);
      if (z.bleibt(rel)) schreibe(path.join(lauf, 'neu', rel), neu); // nur zur Ansicht
      else if (!ex(path.join(ziel, rel)) || lies(path.join(ziel, rel)) !== neu) schreibe(path.join(ziel, rel), neu);
    }
  }
  const fehler = pruefeWerkbank(ziel, b.sprache);
  if (fehler.length) {
    abbruch((b.sprache === 'en' ? 'Incomplete after applying:\n  ' : 'Nach dem Einspielen unvollständig:\n  ') + fehler.join('\n  ') +
      (b.sprache === 'en' ? '\nBackup: ' : '\nSicherung: ') + laufRel + '/alt/');
  }
  paketVermerken(ziel, b.sprache);
  // Was das Paket selbst neu angelegt hat (auch umgezogene Pfade) — nur das löscht Rückgängig.
  const vorherSet = new Set(vorherListe);
  schreibe(path.join(lauf, b.sprache === 'en' ? 'new.txt' : 'neu.txt'),
    sicherbar(ziel).filter((r) => !vorherSet.has(r) && !r.startsWith(laufRel + '/')).join('\n') + '\n');

  // 4. Anleitung für den Agenten im Lauf-Ordner.
  fs.copyFileSync(path.join(INHALT, b.sprache, s.vorlage), path.join(lauf, s.vorlage));
  const geaendert = [...b.gefunden.filter((g) => g.geaendert && !g.eigen), ...zusatzGeaendert].map((g) => g.rel);
  const eigenListe = [...b.eigen, ...b.zusatz.flatMap((z) => z.eigen)];
  const eigenTxt = eigenListe.length ? t.eigen(eigenListe, laufRel) + '\n\n' : '';
  const zusatzTxt = b.zusatz.filter((z) => z.rolleErsetzt).map((z) => {
    const a = zusatzAbschnitt(b.sprache, z.name, 'update');
    return ZUSATZ[z.name].titel[b.sprache] + ':\n\n' + (a || t.zusatzOhneAnleitung);
  }).join('\n\n');
  let befundTxt = befundText(b).replace(/<Zeitstempel>|<timestamp>/, stempel);
  if (umgezogen) befundTxt += '\n' + t.umgeschrieben(umgeschrieben);
  if (konflikte.length) befundTxt += '\n' + t.konflikte + konflikte.join(', ');
  schreibe(path.join(lauf, 'UPDATE.md'), kanal(lies(path.join(INHALT, b.sprache, 'UPDATE.md')))
    .replace('{BEFUND}', befundTxt)
    .replace('{GEAENDERT}', eigenTxt + (geaendert.length ? t.geaendert(geaendert, laufRel, eigeneZeilen) : eigenListe.length ? t.weiterB : t.nichtGeaendert))
    .replace('{KONTEXT_MODUS}', b.gewachsen ? t.gewachsen(regelFehlt) : t.normal)
    .replace('{UMZUG_HINWEIS}', umgezogen ? t.umzugHinweis : '')
    .replace('{ZUSATZ}', zusatzTxt || t.keinZusatz)
    .replace('{ANWEISUNGEN}', t.anweisungen(b.version))
    .replace('{BUDGET}', budgetText(budget(ziel, b.sprache), b.sprache)));
  schreibe(path.join(lauf, s.laufMd), '# ' + s.update + '-' + stempel + '\n\n' +
    '- ' + b.version + ' → ' + VERSION + ' (holderbaum-werkbank ' + PKG.version + ')\n' +
    '- alt/: ' + (zuSichern.join(', ') || '—') + '\n' +
    '- ' + werkzeuge(b.sprache).join(', ') + '\n' +
    b.zusatz.map((z) => '- ' + ZUSATZ[z.name].titel[b.sprache] + ': ' + (z.ersetzt.join(', ') || '—') + '\n').join('') +
    (umgezogen ? '- ' + t.umgeschrieben(umgeschrieben) + (konflikte.length ? ' ' + t.konflikte + konflikte.join(', ') : '') + '\n' : ''));

  aus(befundTxt + '\n\n' + t.weiter(path.join(lauf, 'UPDATE.md')));
}

// ---------------------------------------------------------------- Texte

const ZEILE_DATE = {
  de: "2. Ruf `TZ=<Zeitzone aus der KONTEXT.md> date '+%Y-%m-%d %H:%M %A %Z'` im Terminal auf.",
  en: "2. Run `TZ=<time zone from CONTEXT.md> date '+%Y-%m-%d %H:%M %A %Z'` in the terminal.",
};
const PROJEKTANWEISUNG = {
  de: '```markdown\n# Werkbank-Projekt\n\nJeder verbundene Ordner kann eine Werkbank sein: eine eingerichtete\n' +
    'Arbeitsumgebung mit einer `KONTEXT.md` im Root, die die Anleitung zu\ndieser Werkbank ist.\n\n' +
    '## PFLICHT: Session-Start-Sequenz\n\nVor deiner ersten Antwort — egal ob „hallo", Frage oder Auftrag.\n' +
    'Keine Ausnahmen, auch nicht bei Smalltalk.\n\n1. Lies mit dem Read-Tool die `KONTEXT.md` im Root jedes verbundenen\n' +
    '   Verzeichnisses, das eine hat — nicht aus dem Gedächtnis — und\n   folge ihren Anweisungen vollständig.\n' +
    ZEILE_DATE.de + "\n```\n",
  en: '```markdown\n# Workbench project\n\nAny connected folder can be a Workbench: a set-up working\n' +
    'environment with a `CONTEXT.md` in its root that is the manual for\nthat Workbench.\n\n' +
    '## MANDATORY: Session start sequence\n\nBefore your first response — whether it\'s "hi", a question or a\n' +
    'task. No exceptions, not even for small talk.\n\n1. Use the Read tool to read the `CONTEXT.md` in the root of every\n' +
    '   connected directory that has one — not from memory — and follow\n   its instructions in full.\n' +
    ZEILE_DATE.en + "\n```\n",
};

const TEXTE = {
  de: {
    aktuell: 'Auf dem aktuellen Stand (' + VERSION + ', holderbaum-werkbank ' + PKG.version + ') — nichts zu tun, nichts geändert.',
    schonDa: (k, aktuell) => 'Hier ist schon eine Werkbank (' + k + ' vorhanden). ' + (aktuell
      ? 'Sie ist auf dem Stand dieses Pakets (' + VERSION + ') — nichts zu tun.'
      : 'Sie ist nicht auf dem Stand dieses Pakets (' + VERSION + ').\nAktualisieren — vorher den Nutzer fragen: npx holderbaum-werkbank@latest update'),
    nurGeprueft: 'Geprüft, nichts geändert. Einspielen: npx holderbaum-werkbank@latest update',
    konflikte: 'Nicht verschoben, Ziel existiert schon: ',
    umgeschrieben: (n) => 'Verweise auf neue Pfade umgeschrieben in ' + n + ' Dateien.',
    eigen: (liste, lauf) => 'EIGENE FASSUNGEN — diese Werkzeug-Dateien sind überwiegend selbst geschrieben und\n' +
      'wurden NICHT ersetzt:\n\n' + liste.map((r) => '  - ' + r).join('\n') + '\n\n' +
      'Die neue Produktfassung liegt nur zur Ansicht unter ' + lauf + '/neu/. Nichts tun;\n' +
      'im Bericht ein Satz: „Dein eigener … bleibt, wie er ist."',
    gewachsen: (regelFehlt) => 'MODUS: ERGÄNZEN. Diese Werkbank ist gewachsen (große KONTEXT.md, eigene Fassungen\n' +
      'oder eigenes Regelsystem). Die KONTEXT.md wird NICHT auf die Vorlage umgebaut. Nur die Punkte\n' +
      '1, 4, 7, 10, 16 und 17 unten werden angewandt — jeweils als Einfügung an passender Stelle, ohne\n' +
      'eigene Abschnitte zu verschieben, zusammenzufassen oder umzuformulieren. Alle anderen Punkte\n' +
      'entfallen, auch wenn die KONTEXT.md von der Vorlage abweicht.' +
      (regelFehlt ? '\nDie Werkbank hat eine eigene Regel für „Merk dir das" / „Regel erstellen" statt\n' +
        'werkbank.md: Die bleibt zuständig. Keine Zeile für werkbank.md in den Regel-Index.' : ''),
    normal: 'MODUS: ANGLEICHEN. Die Punkte unten gelten vollständig.',
    nichtGeaendert: 'Keine eigenen Änderungen gefunden — alle Werkzeug-Dateien waren Originale.\nWeiter mit Schritt B.',
    weiterB: 'Sonst keine eigenen Änderungen. Weiter mit Schritt B.',
    geaendert: (liste, lauf, eigen) => 'Diese Werkzeug-Dateien weichen von jeder ausgelieferten Fassung ab —\n' +
      'der Nutzer hat sie angepasst (alte Fassung in ' + lauf + '/alt/):\n\n' +
      liste.map((r) => '  - ' + r).join('\n') + '\n\n' +
      (eigen.length ? 'Die Zeilen, die in keiner ausgelieferten Fassung stehen — also vom Nutzer —,\n' +
        'hat das Paket herausgesucht (mit Zeilennummer der alten Datei):\n\n' + eigen.map((r) => '  - ' + r).join('\n') + '\n\n'
        : 'Eigene Zeilen ließen sich nicht herauslösen (nur gestrichene Zeilen?) — alte Fassung lesen.\n\n') +
      'Ohne Rückfrage übernehmen: Den Inhalt dieser Zeilen (im Zusammenhang der alten\n' +
      'Datei gelesen) als eigene Regel anlegen — Format nach der Werkbank-Regel, mit\n' +
      'ausdrücklichem Vorrang vor der aktiven Rolle. Trigger so eng wie vorher: Stand\n' +
      'die Ergänzung im Sparringpartner, gilt die Regel nur, wenn der Sparringpartner\n' +
      'aktiv ist. Eintrag im Regel-Index. Nie zurück in eine Werkzeug-Datei — die\n' +
      'ersetzt das nächste Update wieder. Im Bericht ein Satz.',
    umzugHinweis: 'Hinweis: Das Paket hat Ordner umbenannt und Verweise in den Markdown-\n' +
      'Dateien umgeschrieben (siehe Befund). Bei Punkt 7 und 8 die neuen Pfade verwenden.',
    anweisungen: (v) => {
      const teile = [];
      teile.push('PROJEKTANWEISUNG. Claude Code: nichts zu tun, nichts erwähnen — die `CLAUDE.md` der Werkbank lädt\n' +
        'die KONTEXT.md. Cowork: Die Projektanweisung (Anweisungen des Cowork-Projekts, nicht die `CLAUDE.md`\n' +
        'eines Ordners) steht in deinem Kontext. Prüfen:\n' +
        '(a) Lässt sie die KONTEXT.md jedes verbundenen Ordners lesen und ihr folgen?\n' +
        '(b) Ruft sie `date` mit `TZ=` auf?\n\n' +
        '- Beides ja: nichts tun, nichts erwähnen.\n' +
        '- Nur (b) fehlt (ein `date`-Aufruf ohne `TZ=`): nur diese Zeile zeigen, als Ersatz für die alte\n' +
        '  `date`-Zeile. Der Platzhalter bleibt wörtlich stehen — der Block gilt für jede Werkbank im Projekt:\n\n' +
        '```markdown\n' + ZEILE_DATE.de + '\n```\n\n' +
        '  Dazu: „In den Anweisungen des Projekts die Zeile mit `date` durch diese ersetzen — dann rechnet\n' +
        '  jeder Agent mit deiner Uhrzeit." Der Rest der Projektanweisung bleibt, auch eigene Zusätze.\n' +
        '- (a) fehlt oder es gibt keine Projektanweisung: diesen Block zeigen (verbatim, Markdown-Codeblock).\n' +
        '  Eigene Zusätze des Nutzers bleiben darunter stehen.\n\n' + PROJEKTANWEISUNG.de +
        '\nWeg: Cowork → Seitenleiste des Projekts → Anweisungen. Claude Code → nichts zu tun, die `CLAUDE.md`\n' +
        'der Werkbank lädt die KONTEXT.md.');
      return teile.length ? teile.join('\n\n') : 'Nichts. Projektanweisung und About Me bleiben, wie sie sind.';
    },
    weiter: (p) => 'NÄCHSTER SCHRITT FÜR DEN AGENTEN:\nLies ' + p + ' vollständig mit dem Read-Tool und folge der Anleitung.',
    keinZusatz: '    Keine Zusatzrolle aktualisiert — entfällt.',
    zusatzOhneAnleitung: 'Rolle aktualisiert. Index-Zeile in der KONTEXT.md unverändert lassen.',
    rolleAngelegt: (titel, ziel) => titel + ' angelegt in: ' + ziel,
    rolleVollstaendig: (titel, n) => 'holderbaum-werkbank ' + PKG.version + ' · ' + titel + ' ' + VERSION + ' vollständig (' + n + ' Dateien)',
    vorhanden: 'Vorhanden, nicht überschrieben: ',
    weiterRolle: 'NÄCHSTER SCHRITT FÜR DEN AGENTEN:',
    rolleDa: (titel, aktuell) => titel + ' ist in dieser Werkbank schon vorhanden. ' + (aktuell
      ? 'Werkbank und Rolle sind auf dem Stand dieses Pakets (' + VERSION + ') — nichts zu tun.\n(Eine vorhandene Rolle aktualisiert nur das update.)'
      : 'Die Werkbank ist nicht auf dem Stand dieses Pakets (' + VERSION + ').\nAktualisieren — vorher den Nutzer fragen: npx holderbaum-werkbank@latest update'),
    nichtAktuell: (titel, befehl) => 'Die Werkbank ist nicht auf dem Stand dieses Pakets (' + VERSION + '). ' + titel + ' setzt ihn voraus.\n' +
      'Zuerst die Werkbank updaten — vorher den Nutzer fragen: npx holderbaum-werkbank@latest update\n' +
      'Danach erneut: npx holderbaum-werkbank@latest ' + befehl,
    keineWerkbank: (ziel) => 'Keine Werkbank in ' + ziel + ' (weder KONTEXT.md noch CONTEXT.md).\n' +
      'Den Ordner der Werkbank angeben (--dir <pfad>) oder dort starten. Neu einrichten: npx holderbaum-werkbank@latest',
    paketUnvollstaendig: (was) => 'Paket unvollständig: ' + was + ' fehlt. npx holderbaum-werkbank@latest verwenden.',
  },
  en: {
    aktuell: 'Up to date (' + VERSION + ', holderbaum-werkbank ' + PKG.version + ') — nothing to do, nothing changed.',
    schonDa: (k, aktuell) => 'A workbench already exists here (' + k + ' present). ' + (aktuell
      ? 'It is on the level of this package (' + VERSION + ') — nothing to do.'
      : 'It is not on the level of this package (' + VERSION + ').\nUpdate — ask the user first: npx holderbaum-werkbank@latest update'),
    nurGeprueft: 'Checked, nothing changed. Apply: npx holderbaum-werkbank@latest update',
    konflikte: 'Not moved, target already exists: ',
    umgeschrieben: (n) => 'References rewritten to the new paths in ' + n + ' files.',
    eigen: (liste, lauf) => 'OWN VERSIONS — these tool files are mostly self-written and were NOT\n' +
      'replaced:\n\n' + liste.map((r) => '  - ' + r).join('\n') + '\n\n' +
      'The new product version is only in ' + lauf + '/neu/ for reference. Do nothing;\n' +
      'one sentence in the report: "Your own … stays as it is."',
    gewachsen: (regelFehlt) => 'MODE: ADD. This workbench has grown (large CONTEXT.md, own versions or own\n' +
      'rule system). CONTEXT.md is NOT restructured to the template. Only points 1, 4, 7, 10, 16 and 17\n' +
      'below apply — each as an insertion in a fitting place, without moving, merging or rewording\n' +
      'own sections. All other points are dropped, even if CONTEXT.md differs from the template.' +
      (regelFehlt ? '\nThe workbench has its own rule for "remember this" / "create a rule" instead of\n' +
        'workbench.md: it stays in charge. No row for workbench.md in the rule index.' : ''),
    normal: 'MODE: ALIGN. The points below apply in full.',
    nichtGeaendert: 'No own changes found — all tool files were originals.\nContinue with step B.',
    weiterB: 'No other own changes. Continue with step B.',
    geaendert: (liste, lauf, eigen) => 'These tool files differ from every shipped version — the user\n' +
      'adapted them (old version in ' + lauf + '/alt/):\n\n' +
      liste.map((r) => '  - ' + r).join('\n') + '\n\n' +
      (eigen.length ? 'The lines that appear in no shipped version — so the user\'s own — were\n' +
        'extracted by the package (with line numbers of the old file):\n\n' + eigen.map((r) => '  - ' + r).join('\n') + '\n\n'
        : 'Own lines could not be extracted (only deleted lines?) — read the old version.\n\n') +
      'Carry over without asking: create the content of these lines (read in the context\n' +
      'of the old file) as an own rule — format per the workbench rule, with explicit\n' +
      'precedence over the active role. Trigger as narrow as before: if the addition\n' +
      'was in the Sparring Partner, the rule only applies while the Sparring Partner is\n' +
      'active. Entry in the rule index. Never back into a tool file — the next update\n' +
      'replaces it again. One sentence in the report.',
    umzugHinweis: 'Note: the package renamed folders and rewrote references in the Markdown\n' +
      'files (see findings). Use the new paths for points 7 and 8.',
    anweisungen: (v) => {
      const teile = [];
      teile.push('PROJECT INSTRUCTIONS. Claude Code: nothing to do, mention nothing — the workbench `CLAUDE.md` loads\n' +
        'CONTEXT.md. Cowork: the project instructions (instructions of the Cowork project, not a folder\'s\n' +
        '`CLAUDE.md`) are in your context. Check:\n' +
        '(a) Do they have the agent read the CONTEXT.md of every connected folder and follow it?\n' +
        '(b) Do they run `date` with `TZ=`?\n\n' +
        '- Both yes: do nothing, mention nothing.\n' +
        '- Only (b) missing (a `date` call without `TZ=`): show only this line, as the replacement for the\n' +
        '  old `date` line. The placeholder stays literally — the block applies to every workbench in the project:\n\n' +
        '```markdown\n' + ZEILE_DATE.en + '\n```\n\n' +
        '  With: "In the project\'s instructions, replace the `date` line with this one — then every\n' +
        '  agent works with your local time." The rest of the instructions stays, own additions too.\n' +
        '- (a) missing or no project instructions at all: show this block (verbatim, Markdown code block).\n' +
        '  The user\'s own additions stay below it.\n\n' + PROJEKTANWEISUNG.en +
        '\nPath: Cowork → project sidebar → Instructions. Claude Code → nothing to do, the workbench `CLAUDE.md`\n' +
        'loads CONTEXT.md.');
      return teile.length ? teile.join('\n\n') : 'Nothing. Project instructions and About Me stay as they are.';
    },
    weiter: (p) => 'NEXT STEP FOR THE AGENT:\nRead ' + p + ' completely with the Read tool and follow it.',
    keinZusatz: '    No additional role updated — dropped.',
    zusatzOhneAnleitung: 'Role updated. Leave the index row in CONTEXT.md as it is.',
    rolleAngelegt: (titel, ziel) => titel + ' created in: ' + ziel,
    rolleVollstaendig: (titel, n) => 'holderbaum-werkbank ' + PKG.version + ' · ' + titel + ' ' + VERSION + ' complete (' + n + ' files)',
    vorhanden: 'Existing, not overwritten: ',
    weiterRolle: 'NEXT STEP FOR THE AGENT:',
    rolleDa: (titel, aktuell) => 'The ' + titel + ' already exists in this workbench. ' + (aktuell
      ? 'Workbench and role are on the level of this package (' + VERSION + ') — nothing to do.\n(An existing role is only refreshed by update.)'
      : 'The workbench is not on the level of this package (' + VERSION + ').\nUpdate — ask the user first: npx holderbaum-werkbank@latest update'),
    nichtAktuell: (titel, befehl) => 'The workbench is not on the level of this package (' + VERSION + '). The ' + titel + ' requires it.\n' +
      'Update the workbench first — ask the user first: npx holderbaum-werkbank@latest update\n' +
      'Then again: npx holderbaum-werkbank@latest ' + befehl,
    keineWerkbank: (ziel) => 'No workbench in ' + ziel + ' (neither KONTEXT.md nor CONTEXT.md).\n' +
      'Name the workbench folder (--dir <path>) or start there. New setup: npx holderbaum-werkbank@latest --en',
    paketUnvollstaendig: (was) => 'Package incomplete: ' + was + ' missing. Use npx holderbaum-werkbank@latest.',
  },
};

// ---------------------------------------------------------------- rolle

function zusatzListe() {
  return 'Zusatzrollen / additional roles:\n' + Object.keys(ZUSATZ).map((n) => {
    const z = ZUSATZ[n];
    return '  ' + (z.befehl.de.split(' ')[1] + ' (EN: ' + z.befehl.en.split(' ')[1] + ')').padEnd(36) + z.titel.de + ' — ' + z.zweck.de;
  }).join('\n') + '\n\nAufruf / usage: npx holderbaum-werkbank@latest rolle <name>   (EN: role <name>)';
}

function befehlRolle(args) {
  const i = args.findIndex((a) => a === 'rolle' || a === 'role');
  const rest = args.slice(i + 1);
  const wunsch = rest.find((a, j) => !a.startsWith('-') && rest[j - 1] !== '--dir');
  const name = zusatzName(wunsch);
  if (!name) abbruch(kanal((wunsch ? 'Unbekannte Zusatzrolle / unknown additional role: ' + wunsch + '\n\n' : '') + zusatzListe()));
  const ziel = zielordner(args, true);
  const vorab = ex(path.join(ziel, 'Workbench')) || args.includes('--en') ? 'en' : 'de';
  if (!istWerkbank(ziel)) abbruch(kanal(TEXTE[vorab].keineWerkbank(ziel)));
  const z = ZUSATZ[name];
  // Sprache wie beim Update; E3 vor E2: Eine vorhandene Rolle aktualisiert nur das Update.
  const sprache0 = args.includes('--de') ? 'de' : vorab === 'en' || (ex(path.join(ziel, 'CONTEXT.md')) && !ex(path.join(ziel, 'KONTEXT.md'))) ? 'en' : 'de';
  const b = befund(ziel, args); // liest nur
  if (ex(path.join(ziel, z.rolle[sprache0]))) abbruch(TEXTE[sprache0].rolleDa(z.titel[sprache0], b.aktuell));
  const sprache = b.sprache;
  const t = TEXTE[sprache];
  if (ex(path.join(ziel, z.rolle[sprache]))) abbruch(t.rolleDa(z.titel[sprache], b.aktuell));
  if (!b.aktuell) abbruch(kanal(t.nichtAktuell(z.titel[sprache], z.befehl[sprache])));
  const d = zusatzDateien(sprache, name);
  if (!d.rolle.length) abbruch(t.paketUnvollstaendig(path.relative(INHALT, zusatzQuelle(sprache, name))));
  const anleitung = zusatzAbschnitt(sprache, name, 'rolle');
  if (!anleitung) abbruch(t.paketUnvollstaendig(path.relative(INHALT, zusatzAnleitung(sprache, name))));
  beschreibbar(ziel);

  const angelegt = [];
  const uebersprungen = [];
  for (const rel of [...d.rolle, ...d.bau, ...(d.register ? [d.register] : [])]) {
    const p = path.join(ziel, rel);
    if (ex(p)) { uebersprungen.push(rel); continue; }
    schreibe(p, lies(path.join(zusatzQuelle(sprache, name), rel)));
    angelegt.push(rel);
  }
  const fehler = pruefeZusatz(ziel, sprache, name, angelegt);
  if (fehler.length) abbruch('Zusatzrolle unvollständig / additional role incomplete:\n  ' + fehler.join('\n  '));
  aus(t.rolleAngelegt(z.titel[sprache], ziel));
  aus(t.rolleVollstaendig(z.titel[sprache], angelegt.length));
  if (uebersprungen.length) aus(t.vorhanden + uebersprungen.join(', '));
  aus('\n' + t.weiterRolle + '\n' + kanal(anleitung));
}

// ---------------------------------------------------------------- Hilfe, Start

// Sprache der Hilfe wie im übrigen Paket: --de/--en, sonst die Werkbank im --dir- bzw. aktuellen Ordner
// (Workbench/ oder nur CONTEXT.md → englisch). Ohne Werkbank deutsch. Sucht nicht und bricht nie ab.
function hilfeSprache(args) {
  if (args.includes('--de')) return 'de';
  if (args.includes('--en')) return 'en';
  const i = args.indexOf('--dir');
  const ziel = i >= 0 && args[i + 1] ? path.resolve(args[i + 1]) : process.cwd();
  return ex(path.join(ziel, 'Workbench')) || (ex(path.join(ziel, 'CONTEXT.md')) && !ex(path.join(ziel, 'KONTEXT.md'))) ? 'en' : 'de';
}

function hilfe(args) {
  if (hilfeSprache(args) === 'en') return hilfeEn();
  aus('holderbaum-werkbank ' + PKG.version + ' (Werkbank ' + VERSION + ')\n\n' +
    'Im Ordner, der die Werkbank ist oder werden soll:\n' +
    '  npx holderbaum-werkbank@latest                    einrichten\n' +
    '  npx holderbaum-werkbank@latest update             aktualisieren\n' +
    '  npx holderbaum-werkbank@latest update --pruefen   nur anzeigen, was ein Update ändert\n' +
    '  npx holderbaum-werkbank@latest update --rueckgaengig   letztes Update zurückdrehen\n' +
    '  npx holderbaum-werkbank@latest pruefen            Werkzeuge prüfen\n' +
    '  npx holderbaum-werkbank@latest rolle <name>       Zusatzrolle anlegen (ohne Namen: Liste;\n' +
    '                                                    englische Werkbank: role <name>)\n\n' +
    'Zusatzrollen:\n' + Object.keys(ZUSATZ).map((n) => '  ' + ZUSATZ[n].befehl.de + ' / ' + ZUSATZ[n].befehl.en + ' — ' +
      ZUSATZ[n].titel.de + ', ' + ZUSATZ[n].zweck.de).join('\n') + '\n' +
    '  Das Update aktualisiert eine Zusatzrolle nur, wo ihr Ordner existiert.\n\n' +
    'Optionen:\n' +
    '  --en           englische Werkbank (Workbench/, CONTEXT.md)\n' +
    '  --dir <pfad>   Ordner statt des aktuellen (update, pruefen und rolle suchen sonst\n' +
    '                 unter den verbundenen Ordnern, wenn hier keine Werkbank ist)\n' +
    '  --version, --help\n\n' +
    'Quelle: ' + PKG.homepage);
}

function hilfeEn() {
  aus('holderbaum-werkbank ' + PKG.version + ' (workbench ' + VERSION + ')\n\n' +
    'In the folder that is or will become the workbench:\n' +
    '  npx holderbaum-werkbank@latest --en               set up\n' +
    '  npx holderbaum-werkbank@latest update             update\n' +
    '  npx holderbaum-werkbank@latest update --check     only show what an update changes\n' +
    '  npx holderbaum-werkbank@latest update --undo      revert the last update\n' +
    '  npx holderbaum-werkbank@latest check              check the tools\n' +
    '  npx holderbaum-werkbank@latest role <name>        add an additional role (without a name: list)\n\n' +
    'Additional roles:\n' + Object.keys(ZUSATZ).map((n) => '  ' + ZUSATZ[n].befehl.en + ' — ' +
      ZUSATZ[n].titel.en + ', ' + ZUSATZ[n].zweck.en).join('\n') + '\n' +
    '  The update refreshes an additional role only where its folder exists.\n\n' +
    'Options:\n' +
    '  --en           English workbench (Workbench/, CONTEXT.md)\n' +
    '  --dir <path>   folder instead of the current one (otherwise update, check and role search\n' +
    '                 the connected folders when there is no workbench here)\n' +
    '  --version, --help\n\n' +
    'Source: ' + PKG.homepage);
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) return hilfe(args);
  if (args.includes('--version') || args.includes('-v')) return aus(PKG.version);
  const befehl = args.find((a, i) => !a.startsWith('-') && args[i - 1] !== '--dir');
  if (!befehl || befehl === 'einrichten' || befehl === 'setup') return befehlEinrichten(args);
  if (befehl === 'update' && (args.includes('--rueckgaengig') || args.includes('--undo'))) return befehlRueckgaengig(args);
  if (befehl === 'update') return befehlUpdate(args);
  if (befehl === 'pruefen' || befehl === 'check') return befehlPruefen(args);
  if (befehl === 'rolle' || befehl === 'role') return befehlRolle(args);
  return abbruch('Unbekannter Befehl / unknown command: ' + befehl + '\nHilfe / help: npx holderbaum-werkbank@latest --help');
}

main();
