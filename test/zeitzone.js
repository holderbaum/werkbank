'use strict';
// Startbefehl Schritt 2 der CLAUDE.md (de, en), Weg „Windows-PowerShell“: liefert Datum, Uhrzeit,
// Wochentag, Offset und Zone in der Zone aus der KONTEXT.md — in Windows PowerShell 5.1 (IANA-Zone über
// die Tabelle im Befehl) und PowerShell 7 (IANA-Zone direkt). Vergleich mit Node (Intl).
// Nur unter Windows (CI windows-latest); sonst ausgelassen.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

if (process.platform !== 'win32') {
  console.log('zeitzone: ausgelassen (nur Windows)');
  process.exit(0);
}

const PLATZHALTER = { de: '<Zeitzone aus der KONTEXT.md>', en: '<time zone from CONTEXT.md>' };
const ZONEN = ['Europe/Berlin', 'Europe/Vienna', 'Europe/Zurich', 'Europe/London', 'America/New_York'];
const SHELLS = ['powershell.exe', 'pwsh'];

const uhr = (zone, d) => new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
const offset = (zone, d) => {
  const n = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
    .formatToParts(d).find((p) => p.type === 'timeZoneName').value;
  return n === 'GMT' ? '+00:00' : n.slice(3);
};

let gelaufen = 0;
for (const [sprache, platzhalter] of Object.entries(PLATZHALTER)) {
  const md = fs.readFileSync(path.join(__dirname, '..', 'werkbank', sprache, 'vorlage', 'CLAUDE.md'), 'utf8');
  const m = md.match(/Windows[- ]PowerShell: `([^`]+)`/);
  assert.ok(m, sprache + ': PowerShell-Weg fehlt in CLAUDE.md');
  assert.ok(m[1].includes(platzhalter), sprache + ': Platzhalter fehlt im PowerShell-Weg');
  for (const shell of SHELLS) {
    if (spawnSync(shell, ['-NoProfile', '-Command', 'exit 0']).status !== 0) {
      console.log('zeitzone: ' + shell + ' nicht vorhanden, ausgelassen');
      continue;
    }
    for (const zone of ZONEN) {
      const befehl = m[1].split(platzhalter).join(zone);
      const vorher = new Date();
      const r = spawnSync(shell, ['-NoProfile', '-NonInteractive', '-EncodedCommand',
        Buffer.from(befehl, 'utf16le').toString('base64')], { encoding: 'utf8' });
      const nachher = new Date();
      const was = sprache + ' ' + shell + ' ' + zone + ': ';
      assert.strictEqual(r.status, 0, was + r.stderr);
      const z = r.stdout.trim().match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}) (\S+) ([+-]\d{2}:\d{2}) (.+)$/);
      assert.ok(z, was + r.stdout);
      assert.ok([uhr(zone, vorher), uhr(zone, nachher)].includes(z[1]), was + z[1] + ' ≠ ' + uhr(zone, vorher));
      assert.ok([offset(zone, vorher), offset(zone, nachher)].includes(z[3]), was + z[3] + ' ≠ ' + offset(zone, vorher));
      assert.ok(z[4] === zone || / Standard Time$/.test(z[4]), was + 'Zone ' + z[4]);
      gelaufen++;
    }
  }
}
assert.ok(gelaufen > 0, 'zeitzone: keine PowerShell gefunden');
console.log('zeitzone: ok (' + gelaufen + ' Aufrufe)');
