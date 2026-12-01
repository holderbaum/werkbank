'use strict';
// PowerShell-Wege der Werkbank unter Windows: Startbefehl (CLAUDE.md Schritt 2, de/en), PowerShell-Fassungen in
// FORMAT.md, Node-Block in umgebungen.md/environments.md — und die Aufrufregeln je Shell an derselben Stelle:
// PowerShell direkt, `cmd.exe` (`powershell -NoProfile -Command "<Befehl>"`, Befehl ohne `"`), Git Bash
// (`powershell -NoProfile -Command - <<'PS'`, Befehl auf stdin), Blöcke als .ps1 über `-File "<Pfad>"`.
// Teil 1 (überall): Befehle und Regeln aus den Texten lesen, Kommandozeilen erzeugen, Quoting prüfen
// (cmd.exe-Metazeichen, Windows-Argumentzerlegung nachgebildet, Heredoc in einer echten bash).
// Teil 2 (nur Windows, CI windows-latest): ausführen in powershell.exe und pwsh direkt, über cmd.exe und über
// Git Bash; Zeit gegen Node (Intl), Node-Block nur auf Syntax (Parser::ParseInput bzw. -File-Lauf ohne Ausführung).
// `node test/zeitzone.js --zeigen` gibt die erzeugten Kommandozeilen aus (de, Europe/Berlin).
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const WURZEL = path.join(__dirname, '..');
const lies = (rel) => fs.readFileSync(path.join(WURZEL, rel), 'utf8').replace(/\r\n/g, '\n');

const SPRACHEN = {
  de: {
    claude: 'werkbank/de/vorlage/CLAUDE.md',
    format: 'werkbank/de/vorlage/Werkbank/Workflows/FORMAT.md',
    umgebungen: 'werkbank/de/zusatz/brueckenbauer/Werkbank/Rollen/Brueckenbauer/umgebungen.md',
    zone: '<Zeitzone aus der KONTEXT.md>', befehl: '<Befehl>', datei: '<Windows-Pfad der .ps1>',
    start: /Unter Windows stattdessen, in PowerShell: `([^`\n]+)`/,
  },
  en: {
    claude: 'werkbank/en/vorlage/CLAUDE.md',
    format: 'werkbank/en/vorlage/Workbench/Workflows/FORMAT.md',
    umgebungen: 'werkbank/en/zusatz/bridge-builder/Workbench/Roles/BridgeBuilder/environments.md',
    zone: '<time zone from CONTEXT.md>', befehl: '<command>', datei: '<Windows path of the .ps1>',
    start: /On Windows instead, in PowerShell: `([^`\n]+)`/,
  },
};
const ZONEN = ['Europe/Berlin', 'Europe/Vienna', 'Europe/Zurich', 'Europe/London', 'America/New_York'];
const PATH_CMD = 'set "PATH=%LOCALAPPDATA%\\Programs\\node;%PATH%"';
const PATH_BASH = 'export PATH="$(cygpath -u "$LOCALAPPDATA")/Programs/node:$PATH"';

// Aufrufregeln aus einem Text: alle Code-Spannen mit `powershell -NoProfile`, nach Art.
function regeln(text, s, wo) {
  const spannen = [...text.matchAll(/`(powershell -NoProfile[^`]*)`/g)].map((m) => m[1]);
  const art = (re) => {
    const t = spannen.filter((x) => re.test(x));
    assert.strictEqual(t.length, 1, wo + ': ' + t.length + ' Aufrufregeln ' + re + ' statt 1');
    return t[0];
  };
  return {
    cmd: art(/-Command "/),
    bash: art(/-Command - <<'\w+'$/),
    file: spannen.some((x) => /-File "/.test(x)) ? art(/-File "/) : null,
  };
}

// Einzeiler für alle drei Wege: kein `"` (cmd.exe-Argument), kein `%` (cmd.exe-Variablen), keine Zeilenumbrüche.
function einzeiler(befehl, wo) {
  assert.ok(befehl && !/["%\n\r]/.test(befehl), wo + ': Befehl enthält " % oder Zeilenumbruch: ' + befehl);
  return befehl;
}
const zeileCmd = (vorlage, s, befehl, wo) => {
  assert.ok(vorlage.includes('"' + s.befehl + '"'), wo + ': Platzhalter in cmd-Regel');
  return vorlage.split(s.befehl).join(einzeiler(befehl, wo));
};
const skriptBash = (kopf, befehl, wo) => {
  const ende = kopf.match(/<<'(\w+)'$/)[1];
  einzeiler(befehl, wo);
  assert.notStrictEqual(befehl.trim(), ende, wo + ': Befehl gleicht der Endmarke');
  return kopf + '\n' + befehl + '\n' + ende + '\n';
};
const zeileFile = (vorlage, s, pfad) => {
  assert.ok(!/["%\n]/.test(pfad), 'Pfad mit " oder %: ' + pfad);
  return vorlage.split(s.datei).join(pfad);
};

// Windows-Argumentzerlegung (MS C runtime / CommandLineToArgvW), wie powershell.exe sie anwendet.
function argv(z) {
  const out = [];
  let i = 0;
  while (i < z.length) {
    while (z[i] === ' ' || z[i] === '\t') i++;
    if (i >= z.length) break;
    let a = '';
    let q = false;
    while (i < z.length && (q || (z[i] !== ' ' && z[i] !== '\t'))) {
      if (z[i] === '\\') {
        let n = 0;
        while (z[i] === '\\') { n++; i++; }
        if (z[i] === '"') { a += '\\'.repeat(n >> 1); if (n % 2) { a += '"'; i++; } } else a += '\\'.repeat(n);
      } else if (z[i] === '"') {
        if (q && z[i + 1] === '"') { a += '"'; i += 2; } else { q = !q; i++; }
      } else a += z[i++];
    }
    out.push(a);
  }
  return out;
}
// cmd.exe: außerhalb von "…" keine Metazeichen, innerhalb kein %; danach Zerlegung wie powershell.exe.
function cmdNachbilden(zeile, wo) {
  const teile = zeile.split('"');
  assert.ok(teile.length % 2 === 1, wo + ': ungerade Zahl von " in ' + zeile);
  teile.forEach((t, k) => {
    if (k % 2 === 0) assert.ok(!/[&|<>^%()!]/.test(t), wo + ': cmd.exe-Metazeichen außerhalb von "…": ' + t);
    else assert.ok(!/%/.test(t), wo + ': % in "…": ' + t);
  });
  return argv(zeile);
}
// powershell.exe -Command: alle Argumente danach, mit Leerzeichen verbunden.
const commandText = (args) => args.slice(args.indexOf('-Command') + 1).join(' ');

// Git Bash nachgebildet: `powershell` als Funktion, die Argumente und stdin festhält.
function bashNachbilden(bash, skript) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-zz-'));
  const f = path.join(d, 'aufruf.sh');
  fs.writeFileSync(f, 'powershell() { printf "%s\\n" "$@" > "$ZZ_ARGS"; cat > "$ZZ_STDIN"; }\n' + skript);
  const env = { ...process.env, ZZ_ARGS: path.join(d, 'args').replace(/\\/g, '/'), ZZ_STDIN: path.join(d, 'stdin').replace(/\\/g, '/') };
  const r = spawnSync(bash, [f.replace(/\\/g, '/')], { encoding: 'utf8', env });
  assert.strictEqual(r.status, 0, 'bash: ' + r.stderr);
  const args = fs.readFileSync(path.join(d, 'args'), 'utf8').split('\n').slice(0, -1);
  const stdin = fs.existsSync(path.join(d, 'stdin')) ? fs.readFileSync(path.join(d, 'stdin'), 'utf8') : '';
  fs.rmSync(d, { recursive: true, force: true });
  return { args, stdin };
}

function gitBash() {
  if (process.platform !== 'win32') return spawnSync('bash', ['-c', 'exit 0']).status === 0 ? 'bash' : null;
  for (const p of [process.env.WERKBANK_GIT_BASH, path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe')]) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

// Befehle je Sprache aus den Texten.
function befehle(sprache, zone) {
  const s = SPRACHEN[sprache];
  const claude = lies(s.claude);
  const format = lies(s.format);
  const umg = lies(s.umgebungen);
  const m = claude.match(s.start);
  assert.ok(m, sprache + ': PowerShell-Weg fehlt in CLAUDE.md');
  assert.ok(m[1].includes(s.zone), sprache + ': Platzhalter fehlt im PowerShell-Weg');
  const start = m[1].split(s.zone).join(zone);
  // FORMAT.md: $t wie im Startbefehl, dann der Ausdruck aus FORMAT.md im selben Aufruf.
  const fz = format.match(/`(\[TimeZoneInfo\]::ConvertTime\(\[DateTimeOffset\]::UtcNow,\$t\)\.ToString\('<Format>'\))`/);
  assert.ok(fz, sprache + ': ConvertTime-Ausdruck fehlt in FORMAT.md');
  const schnitt = start.lastIndexOf('; [TimeZoneInfo]::ConvertTime(');
  assert.ok(schnitt > 0, sprache + ': $t-Teil im Startbefehl nicht gefunden');
  const formatZeit = start.slice(0, schnitt) + '; ' + fz[1].replace('<Format>', 'yyyy-MM-dd HH:mm');
  const zf = format.match(/`(-join \(\(48\.\.57\)[^`]+)`/);
  assert.ok(zf, sprache + ': Zufallszeichen fehlen in FORMAT.md');
  const block = umg.match(/```powershell\n([\s\S]*?)```/);
  assert.ok(block, sprache + ': PowerShell-Block fehlt in ' + s.umgebungen);
  return {
    s, start, formatZeit, zufall: zf[1], block: block[1],
    regelClaude: regeln(claude, s, s.claude), regelUmg: regeln(umg, s, s.umgebungen), format, umg,
  };
}
const parseBefehl = (pfad) => "$e=$null; [void][System.Management.Automation.Language.Parser]::ParseInput([IO.File]::ReadAllText('" +
  pfad + "'),[ref]$null,[ref]$e); if($e){$e | ForEach-Object {$_.Message}}else{'ok'}";

if (process.argv.includes('--zeigen')) {
  const b = befehle('de', 'Europe/Berlin');
  console.log('cmd.exe:\n' + zeileCmd(b.regelClaude.cmd, b.s, b.start, 'de') + '\n');
  console.log('Git Bash:\n' + skriptBash(b.regelClaude.bash, b.start, 'de'));
  console.log('Block aus cmd.exe/Git Bash:\n' + zeileFile(b.regelUmg.file, b.s, 'C:\\Users\\Jo Doe\\AppData\\Local\\Temp\\node-einrichten.ps1'));
  process.exit(0);
}

// ---------- Teil 1: Erzeugung und Quoting (überall) ----------
const BASH = gitBash();
let einheiten = 0;
for (const sprache of Object.keys(SPRACHEN)) {
  const b = befehle(sprache, 'Europe/Berlin');
  const w = (x) => sprache + ' ' + x;
  // Regeln: CLAUDE.md und umgebungen.md gleich (umgebungen.md zusätzlich -ExecutionPolicy Bypass), FORMAT.md verweist.
  const ohneEP = (x) => x.replace(' -ExecutionPolicy Bypass', '');
  assert.strictEqual(ohneEP(b.regelUmg.cmd), b.regelClaude.cmd, w('cmd-Regel umgebungen ≠ CLAUDE.md'));
  assert.strictEqual(ohneEP(b.regelUmg.bash), b.regelClaude.bash, w('bash-Regel umgebungen ≠ CLAUDE.md'));
  assert.ok(b.regelUmg.file && b.regelUmg.file.includes('"' + b.s.datei + '"'), w('-File-Regel fehlt in ' + b.s.umgebungen));
  assert.match(b.format, sprache === 'de' ? /Aus `cmd\.exe` oder Git Bash[^.]*Schritt 2 der `CLAUDE\.md`/ : /From `cmd\.exe` or Git Bash[^.]*step 2 of `CLAUDE\.md`/, w('FORMAT.md ohne Aufrufregel'));
  assert.ok(b.umg.includes(PATH_CMD) && b.umg.includes(PATH_BASH), w('PATH-Zeilen für cmd.exe/Git Bash fehlen'));
  for (const zone of ZONEN) {
    const e = befehle(sprache, zone);
    const proben = [['Startbefehl ' + zone, e.start], ['FORMAT Zeit ' + zone, e.formatZeit], ['FORMAT Zufall', e.zufall],
      ['Parser', parseBefehl('C:\\Users\\Jo Doe\\AppData\\Local\\Temp\\node-einrichten.ps1')]];
    for (const [was, befehl] of proben) {
      // cmd.exe → powershell.exe bekommt den Befehl unverändert.
      const args = cmdNachbilden(zeileCmd(e.regelClaude.cmd, e.s, befehl, w(was)), w(was));
      assert.deepStrictEqual(args.slice(0, 3), ['powershell', '-NoProfile', '-Command'], w(was + ': ' + args));
      assert.strictEqual(commandText(args), befehl, w(was + ': cmd.exe verändert den Befehl'));
      // Git Bash → stdin ist der Befehl, Argumente -NoProfile -Command -.
      if (BASH && process.platform !== 'win32') {
        const r = bashNachbilden(BASH, skriptBash(e.regelClaude.bash, befehl, w(was)));
        assert.deepStrictEqual(r.args, ['-NoProfile', '-Command', '-'], w(was + ': ' + r.args));
        assert.strictEqual(r.stdin, befehl + '\n', w(was + ': bash verändert den Befehl'));
      }
      einheiten++;
    }
  }
  // Block über -File: Pfad mit Leerzeichen und \n, \t im Namen kommt unverändert an (cmd.exe und bash).
  const pfad = 'C:\\Users\\Jo Doe\\AppData\\Local\\Temp\\node-einrichten.ps1';
  const zf = zeileFile(b.regelUmg.file, b.s, pfad);
  assert.deepStrictEqual(cmdNachbilden(zf, w('-File')), ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', pfad], w('-File über cmd.exe'));
  if (BASH && process.platform !== 'win32') {
    assert.deepStrictEqual(bashNachbilden(BASH, zf + '\n').args, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', pfad], w('-File über bash'));
  }
  // Der alte Weg -Command "…" aus bash zerstört $-Variablen (Gegenprobe).
  if (BASH && process.platform !== 'win32') {
    const r = bashNachbilden(BASH, 'powershell -NoProfile -Command "' + b.start + '"\n');
    assert.notStrictEqual(r.args[2], b.start, w('Gegenprobe: bash ließ $ in "…" stehen'));
  }
  einheiten++;
}
console.log('zeitzone: Erzeugung ok (' + einheiten + ' Prüfungen' + (BASH && process.platform !== 'win32' ? ', mit bash' : '') + ')');

if (process.platform !== 'win32') {
  console.log('zeitzone: Ausführung ausgelassen (nur Windows)');
  process.exit(0);
}

// ---------- Teil 2: Ausführung (Windows) ----------
const uhr = (zone, d) => new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
const offset = (zone, d) => {
  const n = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
    .formatToParts(d).find((p) => p.type === 'timeZoneName').value;
  return n === 'GMT' ? '+00:00' : n.slice(3);
};
const vorhanden = (shell) => spawnSync(shell, ['-NoProfile', '-Command', 'exit 0']).status === 0;
const COMSPEC = process.env.ComSpec || 'cmd.exe';
if (process.env.CI) assert.ok(BASH, 'zeitzone: Git Bash fehlt im CI');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-zz-'));

// Wege: [Name, Funktion(befehl) → spawn-Ergebnis]
const wege = (s, regel) => {
  const w = [];
  for (const shell of ['powershell.exe', 'pwsh']) {
    if (!vorhanden(shell)) { console.log('zeitzone: ' + shell + ' nicht vorhanden, ausgelassen'); continue; }
    w.push([shell + ' direkt', (befehl) => spawnSync(shell, ['-NoProfile', '-NonInteractive', '-EncodedCommand',
      Buffer.from(befehl, 'utf16le').toString('base64')], { encoding: 'utf8' })]);
  }
  w.push(['cmd.exe', (befehl) => spawnSync(COMSPEC, ['/d', '/s', '/c', '"' + zeileCmd(regel.cmd, s, befehl, 'cmd') + '"'],
    { encoding: 'utf8', windowsVerbatimArguments: true })]);
  if (BASH) {
    w.push(['Git Bash', (befehl) => {
      const f = path.join(TMP, 'aufruf.sh');
      fs.writeFileSync(f, skriptBash(regel.bash, befehl, 'Git Bash'));
      return spawnSync(BASH, [f.replace(/\\/g, '/')], { encoding: 'utf8' });
    }]);
  } else console.log('zeitzone: Git Bash nicht gefunden, ausgelassen');
  return w;
};
const letzte = (r) => r.stdout.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).pop() || '';

let gelaufen = 0;
for (const sprache of Object.keys(SPRACHEN)) {
  for (const zone of ZONEN) {
    const e = befehle(sprache, zone);
    for (const [weg, lauf] of wege(e.s, e.regelClaude)) {
      const was = sprache + ' ' + weg + ' ' + zone + ': ';
      const vorher = new Date();
      const r = lauf(e.start);
      const nachher = new Date();
      assert.strictEqual(r.status, 0, was + r.stderr);
      const z = letzte(r).match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}) (\S+) ([+-]\d{2}:\d{2}) (.+)$/);
      assert.ok(z, was + JSON.stringify(r.stdout) + r.stderr);
      assert.ok([uhr(zone, vorher), uhr(zone, nachher)].includes(z[1]), was + z[1] + ' ≠ ' + uhr(zone, vorher));
      assert.ok([offset(zone, vorher), offset(zone, nachher)].includes(z[3]), was + z[3] + ' ≠ ' + offset(zone, vorher));
      assert.ok(z[4] === zone || / Standard Time$/.test(z[4]), was + 'Zone ' + z[4]);
      gelaufen++;
      if (zone !== 'Europe/Berlin') continue;
      // FORMAT.md: Zeitstempel und Zufallszeichen auf demselben Weg.
      const v2 = new Date();
      const f = lauf(e.formatZeit);
      const n2 = new Date();
      assert.ok([uhr(zone, v2), uhr(zone, n2)].includes(letzte(f)), was + 'FORMAT Zeit ' + JSON.stringify(f.stdout) + f.stderr);
      const zz = lauf(e.zufall);
      assert.match(letzte(zz), /^[a-z0-9]{6}$/, was + 'FORMAT Zufall ' + JSON.stringify(zz.stdout) + zz.stderr);
      // Node-Block: Syntax über Parser::ParseInput auf demselben Weg.
      const blockDatei = path.join(TMP, 'node-einrichten-' + sprache + '.ps1');
      fs.writeFileSync(blockDatei, e.block);
      const p = lauf(parseBefehl(blockDatei));
      assert.strictEqual(letzte(p), 'ok', was + 'Parser ' + JSON.stringify(p.stdout) + p.stderr);
      gelaufen += 3;
    }
    if (zone !== 'Europe/Berlin') continue;
    // Node-Block über -File (Regel für Blöcke) aus cmd.exe und Git Bash: geparst, nicht ausgeführt.
    const pruef = path.join(TMP, 'Block Pruefung ' + sprache + '.ps1');
    fs.writeFileSync(pruef, "'ok'; exit 0\n" + e.block);
    const zf = zeileFile(e.regelUmg.file, e.s, pruef);
    const rc = spawnSync(COMSPEC, ['/d', '/s', '/c', '"' + zf + '"'], { encoding: 'utf8', windowsVerbatimArguments: true });
    assert.strictEqual(letzte(rc), 'ok', sprache + ' cmd.exe -File: ' + JSON.stringify(rc.stdout) + rc.stderr);
    gelaufen++;
    if (BASH) {
      const f = path.join(TMP, 'file.sh');
      fs.writeFileSync(f, zf + '\n');
      const rb = spawnSync(BASH, [f.replace(/\\/g, '/')], { encoding: 'utf8' });
      assert.strictEqual(letzte(rb), 'ok', sprache + ' Git Bash -File: ' + JSON.stringify(rb.stdout) + rb.stderr);
      gelaufen++;
    }
  }
}
// Nur zur Auskunft: kennt Git Bash IANA-Zonen für `TZ=… date`? (Die CLAUDE.md schickt Windows immer zu PowerShell.)
if (BASH) {
  const r = spawnSync(BASH, ['-c', "TZ=America/New_York date '+%H:%M %Z'"], { encoding: 'utf8' });
  console.log('zeitzone: Auskunft Git Bash TZ=America/New_York date → ' + (r.stdout || '').trim() + ' (Node: ' + uhr('America/New_York', new Date()).slice(11) + ')');
}
fs.rmSync(TMP, { recursive: true, force: true });
assert.ok(gelaufen > 0, 'zeitzone: keine PowerShell gefunden');
console.log('zeitzone: ok (' + gelaufen + ' Aufrufe)');
