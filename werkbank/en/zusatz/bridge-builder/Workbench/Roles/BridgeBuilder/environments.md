<!-- HOLDERBAUM-WERKSTATT · bridge-builder-environments · v5.1 -->
# Environments (build subagent)

Not for the user. Read by the build subagent before every build, together with [[Workbench/Roles/BridgeBuilder/build-guide.md]]; § 1 and § 5 also by the Bridge Builder when there is no report from the build subagent. Covers: detecting the environment, shell, Node, network, file output, installation, prohibitions.

## 1. Detecting the environment

In this order, the first match applies:

| Signal | Environment |
|---|---|
| tool `present_files` available | Cowork |
| working directory under `/sessions/…/mnt/` | Cowork |
| otherwise | Code |

**Operating system (Code):** `node -p process.platform` → `win32`, `darwin` or `linux`. Without Node via a shell probe: `uname -s` returns `Darwin` → macOS, `Linux` → Linux; if the command fails or returns `MINGW…`, `MSYS…`, `CYGWIN…` → Windows. In PowerShell: `$env:OS` = `Windows_NT` → Windows.

**Cowork:** the build runs in a Linux VM; `process.platform` there is `linux` and says nothing about the user's computer. Operating system to the Bridge Builder: `unknown`.

## 2. Shell

| System | Shell |
|---|---|
| Windows | PowerShell (Windows PowerShell 5.1 is present) |
| macOS | zsh or bash |
| Linux, Cowork | bash |

Windows: do not install Git Bash. If the shell tool itself is `cmd.exe` or a bash (Git Bash already present), call PowerShell like this: single-line commands without `"` from `cmd.exe` with `powershell -NoProfile -ExecutionPolicy Bypass -Command "<command>"`, from Git Bash with `powershell -NoProfile -ExecutionPolicy Bypass -Command - <<'PS'`, below it `<command>` and `PS`, each on its own line. Multi-line blocks (§ 3) and commands with `"`: save them with the file tool as `.ps1` in the temp folder (Windows path: `cmd.exe` `echo %TEMP%`, Git Bash `cygpath -w "$TEMP"`), then from either shell `powershell -NoProfile -ExecutionPolicy Bypass -File "<Windows path of the .ps1>"`. Never `-Command "…"` from Git Bash: bash replaces every `$` inside it. If that fails too: abort the build, report `problem — shell — PowerShell not callable — environment: Code`. Do not assume: `timeout`, `unzip`, `rsync`, `mktemp`, `perl`. The build script needs only Node.

Every shell call can be a new session. After a Node setup, set the PATH in every call (§ 3) or call Node with its full path.

Windows paths:
- **Spaces in the path** (e.g. `OneDrive - Company`, a user name with a space): always quote the path, in PowerShell `'<path>'` (stays free of `"`, see above), in `cmd.exe` and Git Bash `"<path>"`. The build call from the workbench root with a relative path needs none.
- **OneDrive:** if the workbench is in a OneDrive folder, files can be "online-only", and syncing locks files briefly (`EBUSY`, `EPERM` when replacing the `.mcpb`, the log or the register). Then repeat the build once; if the error stays: report `problem — OneDrive locks <file> — environment: Code`. Tip the Bridge Builder passes on: in Explorer, right-click the workbench folder and choose "Always keep on this device" (wording not checked).

## 3. Node

Check: `node --version`. Major version 18 or higher → continue with § 4. Otherwise set it up, without admin rights, in the user directory. Version: LTS 22 (`https://nodejs.org/dist/latest-v22.x/`), checksum from `SHASUMS256.txt` of the same source.

**Cowork:** use the VM's Node, install nothing. If it is missing: report `problem — Node missing in the Cowork VM`.

**Windows** (PowerShell, target `%LOCALAPPDATA%\Programs\node`):

```powershell
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
$base = 'https://nodejs.org/dist/latest-v22.x'
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
$sums = (Invoke-WebRequest "$base/SHASUMS256.txt" -UseBasicParsing).Content
$line = ($sums -split "`n" | ForEach-Object { $_.Trim() } |
  Where-Object { $_ -match "node-v[\d.]+-win-$arch\.zip$" } | Select-Object -First 1)
$hash, $file = $line -split '\s+'
$zip = Join-Path $env:TEMP $file
Invoke-WebRequest "$base/$file" -OutFile $zip -UseBasicParsing
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $hash) { throw "Checksum mismatch: $file" }
$unpacked = Join-Path $env:TEMP 'node-unpacked'
Expand-Archive $zip -DestinationPath $unpacked -Force
$target = Join-Path $env:LOCALAPPDATA 'Programs\node'
New-Item -ItemType Directory -Force $target | Out-Null
Copy-Item (Join-Path (Join-Path $unpacked ($file -replace '\.zip$', '')) '*') $target -Recurse -Force
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not (($userPath -split ';') -contains $target)) {
  $new = if ($userPath) { "$userPath;$target" } else { $target }
  [Environment]::SetEnvironmentVariable('Path', $new, 'User')
}
$env:Path = "$target;$env:Path"
node --version
```

- Set the user PATH only via `[Environment]::SetEnvironmentVariable(..., 'User')`, not `setx` (truncates to 1024 characters).
- Also set the PATH in the running process (`$env:Path`, last lines); repeat in later calls: `$env:Path = "$env:LOCALAPPDATA\Programs\node;$env:Path"`.
- On Windows call npm and npx as `npm.cmd` and `npx.cmd`. `npm` alone starts `npm.ps1` in PowerShell, which the execution policy can block.
- The execution policy applies only to `.ps1` files (hence `-ExecutionPolicy Bypass` with `-File`, § 2). Commands that run directly in PowerShell or via `-Command`, including the block above, are not affected.
- Shell `cmd.exe` or Git Bash: `$env:Path` only applies within the PowerShell call. There, in every call first `set "PATH=%LOCALAPPDATA%\Programs\node;%PATH%"` (`cmd.exe`) or `export PATH="$(cygpath -u "$LOCALAPPDATA")/Programs/node:$PATH"` (Git Bash).

**macOS and Linux** (target `~/.local/node`):

```sh
set -e
base=https://nodejs.org/dist/latest-v22.x
os=$(uname -s | tr 'A-Z' 'a-z')
case "$(uname -m)" in x86_64|amd64) arch=x64 ;; arm64|aarch64) arch=arm64 ;; *) echo "Architecture not supported"; exit 1 ;; esac
tmp=$(mktemp -d)
curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
line=$(grep -E "node-v[0-9.]+-$os-$arch\.tar\.gz$" "$tmp/SHASUMS256.txt" | head -n 1)
hash=${line%% *}; file=${line##* }
curl -fsSL "$base/$file" -o "$tmp/$file"
if command -v sha256sum >/dev/null; then actual=$(sha256sum "$tmp/$file" | cut -d' ' -f1)
else actual=$(shasum -a 256 "$tmp/$file" | cut -d' ' -f1); fi
[ "$actual" = "$hash" ] || { echo "Checksum mismatch: $file"; exit 1; }
mkdir -p "$HOME/.local/node"
tar -xzf "$tmp/$file" -C "$HOME/.local/node" --strip-components=1
profile="$HOME/.profile"; [ "$os" = darwin ] && profile="$HOME/.zprofile"
grep -qs '.local/node/bin' "$profile" || echo 'export PATH="$HOME/.local/node/bin:$PATH"' >> "$profile"
export PATH="$HOME/.local/node/bin:$PATH"
node --version
```

In later calls: prepend `export PATH="$HOME/.local/node/bin:$PATH"`.

## 4. Network

Needed:

| Site | For | When |
|---|---|---|
| `nodejs.org` | Node | only during setup (§ 3) |
| `registry.npmjs.org` | dev tooling (typescript, @types/node, @anthropic-ai/mcpb) | on every build |

Signs of a blocked network: `ENOTFOUND`, `EAI_AGAIN`, `ECONNREFUSED`, `ETIMEDOUT`, `getaddrinfo`, HTTP 403 or 407 from the proxy, in PowerShell "The remote name could not be resolved" or "Der Remotename konnte nicht aufgelöst werden".

Then: abort the build. No other download source, no mirror, no package manager as a substitute. Report to the Bridge Builder:
`problem — network — <site> not reachable — environment: <Cowork|Code> — <error message, one line>`

Unblocking (the Bridge Builder tells the user): Cowork → whoever manages the Claude account allows the site (for company accounts the administrator). Code → whoever manages the network (company network, proxy: the IT department).

## 5. File output and installation

The build subagent reports path, environment and operating system. Output and the installation sentence are handled by the Bridge Builder according to this table:

| Environment | Output | Installation |
|---|---|---|
| Cowork | `present_files` with the `.mcpb`, never only the path | macOS: double-click; Windows: click path below (operating system unknown → name both) |
| Code, `darwin` | `open "<folder>"` (Finder), name the path | double-click the file |
| Code, `win32` | `explorer.exe "<folder>"` (Explorer), name the path; exit code 1 from `explorer.exe` is not an error | click path below |
| Code, `linux` | name the path; `xdg-open "<folder>"` if available | in Claude under Settings → Extensions; not checked |

Windows click path, verbatim: Settings → Desktop app → Extensions → "Manage" → drag the file into the area at the bottom → enable the extension.

The English labels of this click path are translated from the German interface and not checked on a device. If the user reports different labels, the labels on the user's screen apply.

`.mcpb` files are not associated with Claude on Windows; double-click does not work there. After installation the connection is usable right away; a restart only after a later change to its settings.

## 6. Forbidden

- `claude mcp add` (on Windows with the desktop app installed not available anyway).
- Entries in `claude_desktop_config.json`, `.claude.json`, `.mcp.json` or any other JSON file by hand.
- Admin installers (`.msi`, `.pkg`), `sudo`, installation into system folders.
- `winget`, `choco`, `brew` and other package managers for Node.
- Installing Git Bash.
- Falling back to other sources when the network is blocked.
===== HOLDERBAUM WERKSTATT · FILE FULLY LOADED =====
