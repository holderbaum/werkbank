#!/usr/bin/env bash
#
# Baut EINEN Konnektor als MCPB-Bundle. Aufruf aus dem Konnektor-Verzeichnis
# (normalerweise über bin/bauen.sh, das in /tmp statt in Nextcloud baut):
#   ../bin/build-bundle.sh [patch|minor|major|x.y.z]     (Default: patch)
#
# Umgebung:
#   DELIVERABLES   Zielordner für <name>.mcpb (Default: ../Deliverables)
#
# Garantiert:
#   1. Ordnername == manifest.json "name" == "display_name" == werkbank-<produkt>.
#   2. 0 Runtime-Dependencies — Ausnahme nur mit "allowRuntimeDeps": true.
#   3. Eine Version in package.json und manifest.json. Claude erkennt Updates
#      nur an der Versionsnummer.
#   4. Keine Version zweimal (auslieferungen.log). Override: FORCE=1
#   5. Smoke-Test des frisch entpackten Bundles (initialize + tools/list).
#      Erst danach werden Versionen geschrieben und das Deliverable ersetzt.
set -euo pipefail

BUMP="${1:-patch}"
CONN="$PWD"
DIRNAME="$(basename "$CONN")"
OUTDIR="${DELIVERABLES:-$CONN/../Deliverables}"

[ -f "$CONN/manifest.json" ] || { echo "✗ Kein manifest.json. Aus dem Konnektor-Ordner aufrufen."; exit 1; }
[ -f "$CONN/package.json" ]  || { echo "✗ Kein package.json."; exit 1; }

NAME="$(node -p "require('$CONN/manifest.json').name")"
[ "$NAME" = "$DIRNAME" ] || { echo "✗ Ordner '$DIRNAME' ≠ manifest name '$NAME'. Namensregel: identisch, werkbank-<produkt>."; exit 1; }
case "$NAME" in werkbank-*) ;; *) echo "✗ Name '$NAME' beginnt nicht mit werkbank-."; exit 1;; esac
# Claude Desktop bildet den Tool-Präfix aus display_name (nicht aus name):
# "Werkbank Oura" wird zu Werkbank_Oura__…  Darum muss display_name == name sein.
DISP="$(node -p "require('$CONN/manifest.json').display_name || ''")"
[ -z "$DISP" ] || [ "$DISP" = "$NAME" ] || { echo "✗ display_name '$DISP' ≠ name '$NAME'. Claude baut den Tool-Präfix aus display_name — beide identisch setzen."; exit 1; }

OLD="$(node -p "require('$CONN/package.json').version")"
DEPCOUNT="$(node -p "Object.keys(require('$CONN/package.json').dependencies || {}).length")"
ALLOW="$(node -p "require('$CONN/package.json').allowRuntimeDeps === true")"
if [ "$DEPCOUNT" != "0" ] && [ "$ALLOW" != "true" ]; then
  echo "✗ $DEPCOUNT Runtime-Dependency(s) — Regel ist 0. Ausnahme: \"allowRuntimeDeps\": true + Begründung in KONTEXT.md."
  exit 1
fi

NEW="$(node -e '
const [old, bump] = process.argv.slice(1);
if (/^\d+\.\d+\.\d+$/.test(bump)) { process.stdout.write(bump); process.exit(0); }
let [a, b, c] = old.split(".").map(Number);
if (bump === "major") { a++; b = 0; c = 0; } else if (bump === "minor") { b++; c = 0; }
else if (bump === "patch") { c++; } else { console.error("Ungültiger Bump: " + bump); process.exit(1); }
process.stdout.write(`${a}.${b}.${c}`);
' "$OLD" "$BUMP")"

LOG="$CONN/auslieferungen.log"
if [ "${FORCE:-0}" != "1" ] && [ -f "$LOG" ] && grep -qE "v${NEW//./\\.}( |$)" "$LOG"; then
  echo "✗ v$NEW steht schon in auslieferungen.log. Höher bumpen."; exit 1
fi

ENTRY="$(node -p "require('$CONN/manifest.json').server.entry_point")"
# Hart eingetragene Versionen (serverInfo) in einer Datei von OLD auf NEW ziehen.
patchver() { [ -f "$1" ] || return 0; node -e '
const fs=require("fs"); const [f,o,n]=process.argv.slice(1);
const re=new RegExp("version:\\s*\""+o.replace(/\./g,"\\.")+"\"","g");
fs.writeFileSync(f, fs.readFileSync(f,"utf8").replace(re,"version: \""+n+"\""));' "$1" "$OLD" "$NEW"; }

STAGE="$(mktemp -d)"; trap 'rm -rf "$STAGE"' EXIT
if [ -f "$CONN/tsconfig.json" ]; then
  MODE=ts
  [ -x "$CONN/node_modules/.bin/tsc" ] || ( cd "$CONN" && npm install --ignore-scripts --no-audit --no-fund >/dev/null )
  echo "→ tsc"
  # Altes dist/ weg, sonst landen Dateien früherer Versionen im Bundle.
  rm -rf "$CONN/dist"
  ( cd "$CONN" && npx tsc )
  cp -R "$CONN/dist" "$STAGE/dist"
  patchver "$STAGE/dist/index.js"
  PKGDIR="$STAGE"
else
  # Reines JavaScript (*.mjs): Server liegt im Bundle unter server/.
  MODE=js
  mkdir -p "$STAGE/server/tools"
  cp "$CONN"/*.mjs "$STAGE/server/"
  if [ -d "$CONN/tools" ]; then cp "$CONN"/tools/*.mjs "$STAGE/server/tools/"; fi
  patchver "$STAGE/server/index.mjs"
  PKGDIR="$STAGE/server"
fi
if [ -f "$CONN/icon.png" ]; then cp "$CONN/icon.png" "$STAGE/"; fi
node -e '
const fs = require("fs");
const [conn, stage, pkgdir, version] = process.argv.slice(1);
const m = JSON.parse(fs.readFileSync(`${conn}/manifest.json`, "utf8")); m.version = version;
fs.writeFileSync(`${stage}/manifest.json`, JSON.stringify(m, null, 2) + "\n");
const p = JSON.parse(fs.readFileSync(`${conn}/package.json`, "utf8"));
const out = { name: p.name, version, description: p.description, type: p.type, main: p.main, dependencies: p.dependencies || {} };
fs.writeFileSync(`${pkgdir}/package.json`, JSON.stringify(out, null, 2) + "\n");
' "$CONN" "$STAGE" "$PKGDIR" "$NEW"
printf "%s\n" "*.ts" "*.map" ".DS_Store" ".git/" > "$STAGE/.mcpbignore"
if [ "$DEPCOUNT" != "0" ]; then
  echo "→ Runtime-Dependencies installieren (Ausnahme allowRuntimeDeps)"
  ( cd "$PKGDIR" && npm install --omit=dev --ignore-scripts --no-audit --no-fund >/dev/null )
fi

OUT_TMP="$STAGE/$NAME.mcpb"
echo "→ pack"
( cd "$STAGE" && npx --yes @anthropic-ai/mcpb@2.1.2 pack . "$OUT_TMP" >/dev/null )

VRF="$STAGE/vrf"; mkdir "$VRF"; ( cd "$VRF" && unzip -q "$OUT_TMP" )
RESP="$(printf '%s\n' \
  '{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"build","version":"0"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' \
  | ( cd "$VRF" && timeout 20 node "$ENTRY" ) 2>/dev/null | grep '^{' | head -2 || true)"
echo "$RESP" | head -1 | grep -q '"result"' || { echo "✗ initialize fehlgeschlagen:"; echo "$RESP"; exit 1; }
TOOLS="$(echo "$RESP" | sed -n 2p | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).result.tools.length)}catch{console.log(0)}})')"
[ "$TOOLS" -gt 0 ] || { echo "✗ tools/list leer oder fehlerhaft."; exit 1; }

node -e '
const fs = require("fs");
const [version, ...files] = process.argv.slice(1);
for (const f of files) { const j = JSON.parse(fs.readFileSync(f, "utf8")); j.version = version; fs.writeFileSync(f, JSON.stringify(j, null, 2) + "\n"); }
' "$NEW" "$CONN/package.json" "$CONN/manifest.json"
patchver "$CONN/src/index.ts"; patchver "$CONN/index.mjs"
mkdir -p "$OUTDIR"; cp "$OUT_TMP" "$OUTDIR/$NAME.mcpb"
printf '%s v%s\n' "$(TZ=Europe/Berlin date '+%Y-%m-%d %H:%M')" "$NEW" >> "$LOG"
echo "✓ $NAME v$OLD → v$NEW, $TOOLS Tools, Deliverable ersetzt: Deliverables/$NAME.mcpb"
