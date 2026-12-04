<!-- HOLDERBAUM-WERKSTATT · brueckenbauer-umgebungen · v5.1 -->
# Umgebungen (Bau-Subagent)

Nicht für den Nutzer. Gelesen vom Bau-Subagenten vor jedem Bau, zusammen mit [[Werkbank/Rollen/Brueckenbauer/bau-anleitung.md]]; § 1 und § 5 auch vom Brückenbauer, wenn keine Rückmeldung des Bau-Subagenten vorliegt. Regelt: Umgebung erkennen, Shell, Node, Netz, Dateiausgabe, Installation, Verbote.

## 1. Umgebung erkennen

Reihenfolge, erster Treffer gilt:

| Signal | Umgebung |
|---|---|
| Werkzeug `present_files` verfügbar | Cowork |
| Arbeitsverzeichnis unter `/sessions/…/mnt/` | Cowork |
| sonst | Code |

**Betriebssystem (Code):** `node -p process.platform` → `win32`, `darwin` oder `linux`. Ohne Node per Shell-Probe: `uname -s` liefert `Darwin` → macOS, `Linux` → Linux; schlägt der Befehl fehl oder liefert `MINGW…`, `MSYS…`, `CYGWIN…` → Windows. In PowerShell: `$env:OS` = `Windows_NT` → Windows.

**Cowork:** Gebaut wird in einer Linux-VM; `process.platform` ist dort `linux` und sagt nichts über den Rechner des Nutzers. Betriebssystem an den Brückenbauer: `unbekannt`.

## 2. Shell

| System | Shell |
|---|---|
| Windows | PowerShell (Windows PowerShell 5.1 ist vorhanden) |
| macOS | zsh oder bash |
| Linux, Cowork | bash |

Windows: Kein Git Bash nachinstallieren. Ist das Shell-Werkzeug selbst `cmd.exe` oder eine bash (Git Bash schon vorhanden), PowerShell so aufrufen: einzeilige Befehle ohne `"` aus `cmd.exe` mit `powershell -NoProfile -ExecutionPolicy Bypass -Command "<Befehl>"`, aus Git Bash mit `powershell -NoProfile -ExecutionPolicy Bypass -Command - <<'PS'`, darunter `<Befehl>` und `PS` je in einer eigenen Zeile. Mehrzeilige Blöcke (§ 3) und Befehle mit `"`: mit dem Datei-Werkzeug als `.ps1` im Temp-Ordner speichern (Windows-Pfad: `cmd.exe` `echo %TEMP%`, Git Bash `cygpath -w "$TEMP"`), dann aus beiden Shells `powershell -NoProfile -ExecutionPolicy Bypass -File "<Windows-Pfad der .ps1>"`. Nie `-Command "…"` aus Git Bash: bash ersetzt darin jedes `$`. Geht auch das nicht: Bau abbrechen, Rückmeldung `Problem — Shell — PowerShell nicht aufrufbar — Umgebung: Code`. Nicht voraussetzen: `timeout`, `unzip`, `rsync`, `mktemp`, `perl`. Das Bauskript braucht nur Node.

Jeder Shell-Aufruf kann eine neue Sitzung sein. Nach einer Node-Einrichtung in jedem Aufruf den PATH setzen (§ 3) oder Node mit vollem Pfad aufrufen.

Windows-Pfade:
- **Leerzeichen im Pfad** (z. B. `OneDrive - Firma`, Nutzername mit Leerzeichen): Pfad immer in Anführungszeichen, in PowerShell `'<Pfad>'` (bleibt frei von `"`, siehe oben), in `cmd.exe` und Git Bash `"<Pfad>"`. Der Bauaufruf aus dem Werkbank-Root mit relativem Pfad braucht keine.
- **OneDrive:** Liegt die Werkbank in einem OneDrive-Ordner, können Dateien „nur online verfügbar" sein, und die Synchronisierung sperrt Dateien kurz (`EBUSY`, `EPERM` beim Ersetzen der `.mcpb`, beim Log oder beim Register). Dann den Bau einmal wiederholen; bleibt der Fehler: Rückmeldung `Problem — OneDrive sperrt <Datei> — Umgebung: Code`. Tipp, den der Brückenbauer weitergibt: im Explorer per Rechtsklick auf den Werkbank-Ordner „Immer auf diesem Gerät beibehalten" wählen (Wortlaut nicht geprüft).

## 3. Node

Prüfen: `node --version`. Hauptversion 18 oder höher → weiter mit § 4. Sonst einrichten, ohne Adminrechte, ins Benutzerverzeichnis. Version: LTS 22 (`https://nodejs.org/dist/latest-v22.x/`), Prüfsumme aus `SHASUMS256.txt` derselben Quelle.

**Cowork:** Node der VM verwenden, nichts installieren. Fehlt es: `Problem — Node fehlt in der Cowork-VM` melden.

**Windows** (PowerShell, Ziel `%LOCALAPPDATA%\Programs\node`):

```powershell
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
$basis = 'https://nodejs.org/dist/latest-v22.x'
$arch  = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
$summen = (Invoke-WebRequest "$basis/SHASUMS256.txt" -UseBasicParsing).Content
$zeile = ($summen -split "`n" | ForEach-Object { $_.Trim() } |
  Where-Object { $_ -match "node-v[\d.]+-win-$arch\.zip$" } | Select-Object -First 1)
$hash, $datei = $zeile -split '\s+'
$zip = Join-Path $env:TEMP $datei
Invoke-WebRequest "$basis/$datei" -OutFile $zip -UseBasicParsing
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $hash) { throw "Prüfsumme falsch: $datei" }
$entpackt = Join-Path $env:TEMP 'node-entpackt'
Expand-Archive $zip -DestinationPath $entpackt -Force
$ziel = Join-Path $env:LOCALAPPDATA 'Programs\node'
New-Item -ItemType Directory -Force $ziel | Out-Null
Copy-Item (Join-Path (Join-Path $entpackt ($datei -replace '\.zip$', '')) '*') $ziel -Recurse -Force
$nutzer = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not (($nutzer -split ';') -contains $ziel)) {
  $neu = if ($nutzer) { "$nutzer;$ziel" } else { $ziel }
  [Environment]::SetEnvironmentVariable('Path', $neu, 'User')
}
$env:Path = "$ziel;$env:Path"
node --version
```

- Nutzer-PATH nur über `[Environment]::SetEnvironmentVariable(..., 'User')`, nicht `setx` (kürzt auf 1024 Zeichen).
- PATH zusätzlich im laufenden Prozess setzen (`$env:Path`, letzte Zeilen); in späteren Aufrufen wiederholen: `$env:Path = "$env:LOCALAPPDATA\Programs\node;$env:Path"`.
- npm und npx unter Windows als `npm.cmd` und `npx.cmd` aufrufen. `npm` allein startet in PowerShell `npm.ps1`, das die Ausführungsrichtlinie blockieren kann.
- Die Ausführungsrichtlinie gilt nur für `.ps1`-Dateien (deshalb `-ExecutionPolicy Bypass` bei `-File`, § 2). Befehle, die direkt in PowerShell oder über `-Command` laufen, auch der Block oben, betrifft sie nicht.
- Shell `cmd.exe` oder Git Bash: `$env:Path` gilt nur im PowerShell-Aufruf. Dort in jedem Aufruf vorher `set "PATH=%LOCALAPPDATA%\Programs\node;%PATH%"` (`cmd.exe`) bzw. `export PATH="$(cygpath -u "$LOCALAPPDATA")/Programs/node:$PATH"` (Git Bash).

**macOS und Linux** (Ziel `~/.local/node`):

```sh
set -e
basis=https://nodejs.org/dist/latest-v22.x
os=$(uname -s | tr 'A-Z' 'a-z')
case "$(uname -m)" in x86_64|amd64) arch=x64 ;; arm64|aarch64) arch=arm64 ;; *) echo "Architektur nicht unterstützt"; exit 1 ;; esac
tmp=$(mktemp -d)
curl -fsSL "$basis/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
zeile=$(grep -E "node-v[0-9.]+-$os-$arch\.tar\.gz$" "$tmp/SHASUMS256.txt" | head -n 1)
hash=${zeile%% *}; datei=${zeile##* }
curl -fsSL "$basis/$datei" -o "$tmp/$datei"
if command -v sha256sum >/dev/null; then ist=$(sha256sum "$tmp/$datei" | cut -d' ' -f1)
else ist=$(shasum -a 256 "$tmp/$datei" | cut -d' ' -f1); fi
[ "$ist" = "$hash" ] || { echo "Prüfsumme falsch: $datei"; exit 1; }
mkdir -p "$HOME/.local/node"
tar -xzf "$tmp/$datei" -C "$HOME/.local/node" --strip-components=1
profil="$HOME/.profile"; [ "$os" = darwin ] && profil="$HOME/.zprofile"
grep -qs '.local/node/bin' "$profil" || echo 'export PATH="$HOME/.local/node/bin:$PATH"' >> "$profil"
export PATH="$HOME/.local/node/bin:$PATH"
node --version
```

In späteren Aufrufen: `export PATH="$HOME/.local/node/bin:$PATH"` voranstellen.

## 4. Netz

Gebraucht werden:

| Seite | Wofür | Wann |
|---|---|---|
| `nodejs.org` | Node | nur bei Einrichtung (§ 3) |
| `registry.npmjs.org` | Dev-Werkzeug (typescript, @types/node, @anthropic-ai/mcpb) | bei jedem Bau |

Erkennungszeichen für gesperrtes Netz: `ENOTFOUND`, `EAI_AGAIN`, `ECONNREFUSED`, `ETIMEDOUT`, `getaddrinfo`, HTTP 403 oder 407 vom Proxy, in PowerShell „Der Remotename konnte nicht aufgelöst werden" bzw. „The remote name could not be resolved".

Dann: Bau abbrechen. Keine andere Downloadquelle, kein Spiegel, kein Paketmanager als Ersatz. Rückmeldung an den Brückenbauer:
`Problem — Netz — <Seite> nicht erreichbar — Umgebung: <Cowork|Code> — <Fehlermeldung, eine Zeile>`

Freigabe (sagt der Brückenbauer dem Nutzer): Cowork → wer das Claude-Konto verwaltet, lässt die Seite zu (bei Firmenkonten der Administrator). Code → wer das Netz verwaltet (Firmennetz, Proxy: die IT).

## 5. Dateiausgabe und Installation

Der Bau-Subagent meldet Pfad, Umgebung und Betriebssystem. Ausgabe und Installationssatz übernimmt der Brückenbauer nach dieser Tabelle:

| Umgebung | Ausgabe | Installation |
|---|---|---|
| Cowork | `present_files` mit der `.mcpb`, nie nur Pfad | macOS: Doppelklick; Windows: Klickpfad unten (Betriebssystem unbekannt → beide nennen) |
| Code, `darwin` | `open "<Ordner>"` (Finder), Pfad nennen | Doppelklick auf die Datei |
| Code, `win32` | `explorer.exe "<Ordner>"` (Explorer), Pfad nennen; Exit-Code 1 von `explorer.exe` ist kein Fehler | Klickpfad unten |
| Code, `linux` | Pfad nennen; `xdg-open "<Ordner>"`, falls vorhanden | In Claude unter Einstellungen → Erweiterungen; nicht geprüft |

Klickpfad Windows, wörtlich: Einstellungen → Desktop-App → Erweiterungen → „Verwalten" → Datei unten hineinziehen → Erweiterung aktivieren.

`.mcpb`-Dateien sind unter Windows nicht mit Claude verknüpft; Doppelklick funktioniert dort nicht. Nach der Installation ist die Anbindung sofort nutzbar; Neustart nur nach einer späteren Änderung ihrer Einstellungen.

## 6. Verboten

- `claude mcp add` (unter Windows mit installierter Desktop-App ohnehin nicht verfügbar).
- Eintrag in `claude_desktop_config.json`, `.claude.json`, `.mcp.json` oder eine andere JSON-Datei von Hand.
- Admin-Installer (`.msi`, `.pkg`), `sudo`, Installation in Systemordner.
- `winget`, `choco`, `brew` und andere Paketmanager für Node.
- Git Bash nachinstallieren.
- Bei gesperrtem Netz auf andere Quellen ausweichen.
===== HOLDERBAUM-WERKSTATT · DATEI VOLLSTÄNDIG GELADEN =====
