# Build guide (for the build helper)

This file is **not for the person**. It's the technical SOP for
the helper the Bridge Builder tasks with the actual build. It's
self-contained — you need no other rule files.

In your report back to the Bridge Builder, speak technically and
clearly, but briefly. The Bridge Builder translates for the
person. **Never** give the person raw tech output.

---

## Principles (non-negotiable)

1. **Use-case-first.** No tool is built because the API allows
   it. Every tool covers exactly one use case confirmed by the
   Bridge Builder.

2. **Minimal toolset.** Start with the smallest set of tools
   that reaches the goal. Extension only through new use cases.
   Cut dead wood.

3. **Secrets only via keychain.** No token, no key, no secret
   ever in plain text in a file or in code. Mechanism: MCPB
   `user_config` with `"sensitive": true` → Claude Desktop
   encrypts it in the OS keychain → available at runtime as an
   env variable. No 1Password, no `op` CLI, no terminal secret.

4. **One click, not a terminal.** Delivery is always a `.mcpb`
   bundle. The person double-clicks. No editing JSON, no
   dependencies by hand.

5. **0 runtime dependencies (SovereignStack).** A connector has
   **zero** runtime dependencies. It runs on Node builtins alone:
   `fetch` for HTTP, `node:crypto`, `node:fs`, `node:readline`.
   The MCP protocol lives in `src/mcp.ts` (its own JSON-RPC-over-
   stdio core) — **no `@modelcontextprotocol/sdk`, no npm runtime
   package**. `dependencies` in package.json is empty. Dev tooling
   (typescript, mcpb) may stay in `devDependencies`, because it's
   never shipped.

   **Why:** fewer moving parts, no node_modules in the bundle, and
   the former top bug ("SDK missing from the bundle → server dies
   after initialize") is structurally impossible — there's nothing
   that could be missing. The bundle is a few KB instead of several
   MB.

   **Only exception:** if a connector truly needs a hard binding
   that Node builtins can't cover (e.g. a native DB driver), it's a
   justification-required, case-by-case decision: set
   `"allowRuntimeDeps": true` in package.json AND justify it in
   the `KONTEXT.md`. Without both, the build script refuses the
   build. Get the Bridge Builder's sign-off — don't set it quietly.

---

## The four duties (on EVERY build and EVERY change)

**DUTY 1 — Build it yourself.** You build the bundle yourself
with `npm run bundle` (which calls `bin/build-bundle.sh`). You
never tell anyone to build it themselves. If a step is missing
(e.g. `node_modules` with the dev tooling), you run it.

**DUTY 2 — Raise the version.** Before every bundle the version
is raised. The build script does this automatically (patch by
default; `npm run bundle minor` for a new tool/feature). Claude
Desktop detects updates **only** by the version number — same
version = no update.

**DUTY 3 — Report the path.** You give the Bridge Builder the
path to the finished `<name>-v<version>.mcpb`. The Bridge
Builder does the `present_files` and the ready-now reminder.

**DUTY 4 — Never build on a taken version.** The build script
keeps an `auslieferungen.log` per connector and refuses the
build if the target version already exists there or as a
`-v*.mcpb`. This stop is never a bug in the script but a
finding: some earlier build wasn't written back. You then bump
higher — `FORCE=1` only after explicitly checking back with the
Bridge Builder. Always report the final version number
explicitly, so the Bridge Builder can keep its register
(`connections.md`).

Reminder: **build → bump → report path + version.**

---

## Preflight (once per computer)

Before you build, check quietly:

1. **node + npm present?** `node --version && npm --version`.
   If missing: report "build kit missing" to the Bridge Builder.
   If you're allowed to install Node, do it non-interactively
   (e.g. via the official installer package / the system's
   package manager) and guide the person with at most one click.
   Never make the person cobble together a terminal.

2. **Toolchain present?** There must be:
   - `Workbench/Connectors/bin/build-bundle.sh`
   - `Workbench/Connectors/_vorlage/` (template, incl. `src/mcp.ts`)
   These come with the installation of the role. If they're
   missing: report it to the Bridge Builder.

---

## Flow for a new connector

1. **Research the API** (or use the research helper's result):
   auth type, core resources, possible operations, rate limits.

2. **Copy the template:** `_vorlage/` → `Workbench/Connectors/<name>/`.
   The template already ships `src/mcp.ts` (the zero-dep MCP core) —
   you normally don't touch it, you just register tools.

3. **Implement:**
   - `KONTEXT.md` — use cases, confirmed toolset, API reference,
     status.
   - `manifest.json` — MCPB manifest (`manifest_version` 0.3),
     `user_config` fields, secrets `"sensitive": true`.
   - `src/config.ts` — read secret/config from env.
   - `src/tools/*.ts` — one file per tool. Each tool exports a
     `Tool` object (`{ definition, execute }`, type from `../mcp.js`).
     HTTP with the built-in `fetch` — no axios, no node-fetch.
   - `src/index.ts` — import tools, register them in `serve({...})`,
     version from `package.json`.

   Code rules: TypeScript strict, no `any`, files under 200
   lines, comments only for WHY. **No new npm deps** — if
   something's missing, check the Node builtins first.

4. **Build + test:**
   ```
   cd Workbench/Connectors/<name>
   npm install      # once, pulls ONLY dev tooling (no runtime package)
   npm run bundle   # builds + bumps + packs + smoke test (initialize)
   ```
   `npm run bundle` is the ONLY delivery path. Never call
   `mcpb pack` directly. No hand bump.

5. **Report the path:** `Workbench/Connectors/<name>/<name>-v<version>.mcpb`
   to the Bridge Builder.

---

## The mistakes that used to wreck connectors

Two classes of mistake used to kill connectors by the dozen.
Both are **structurally gone** with the 0-dep build — as long as
you use `npm run bundle` and NOT `mcpb pack` directly.

1. **SDK / node_modules missing from the bundle.** Used to be the
   most common connector bug: without `@modelcontextprotocol/sdk`
   the server died right after `initialize`. **Can't happen
   anymore** — there is no SDK and no runtime node_modules. The MCP
   core lives as compiled `dist/mcp.js` in the bundle. The smoke
   test still checks that `initialize` responds; if it fails, NO
   broken `.mcpb` is produced.

2. **devDependencies land in the bundle.** The whole
   `node_modules` tree (typescript, tsx, esbuild, mcpb) used to
   get packed — huge and error-prone. The script builds from a
   clean staging area (dist + package.json + manifest, **no
   node_modules**). Dev tooling can no longer slip in.
   `.mcpbignore` additionally excludes `node_modules/` entirely.

Consequence for you: the correct and only path is
`npm run bundle` — it enforces 0 runtime deps (guard), clean
staging, and a smoke test. If the smoke test is red: do NOT ship
the bundle, report the error to the Bridge Builder.

---

## manifest.json — reference (manifest_version 0.3)

```json
{
  "manifest_version": "0.3",
  "name": "werkbank-<name>",
  "version": "1.0.0",
  "description": "<description>",
  "author": { "name": "Holderbaum Studios" },
  "server": {
    "type": "node",
    "entry_point": "dist/index.js",
    "mcp_config": {
      "command": "node",
      "args": ["${__dirname}/dist/index.js"],
      "env": {
        "KONNEKTOR_API_TOKEN": "${user_config.api_token}"
      }
    }
  },
  "user_config": {
    "api_token": {
      "type": "string",
      "title": "API Token",
      "description": "The service's key",
      "required": true,
      "sensitive": true
    }
  },
  "license": "MIT"
}
```

Further non-sensitive fields (board_id, project_id, URLs): as
additional `user_config` fields with `"sensitive": false`,
passed through in `server.mcp_config.env`.

**Important:** `package.json` MUST go into the bundle (the
server reads its version from it). The build script ensures this
— do not add it to `.mcpbignore`.

---

## src/mcp.ts — the zero-dep core (background)

`src/mcp.ts` replaces the SDK. It reads newline-delimited
JSON-RPC 2.0 from stdin and answers `initialize`, `tools/list`,
`tools/call`, `ping`; notifications (`notifications/initialized`)
are not answered. Everything on stdout is protocol — **never
`console.log`**, logs go to stderr. You don't touch this file on
normal builds; it's stable. If you do change it (e.g. a new MCP
method), it stays 0-dep too (Node builtins only).

A tool looks like this:

```ts
import type { Tool } from "../mcp.js";

export const exampleTool: Tool = {
  definition: {
    name: "example",
    description: "What the tool does — clear enough for Claude to use it right.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
    },
  },
  execute: async (args) => {
    const res = await fetch("https://api.example.com/...", {
      headers: { Authorization: `Bearer ${process.env.KONNEKTOR_API_TOKEN}` },
    });
    return { content: [{ type: "text", text: await res.text() }] };
  },
};
```

---

## config.ts — secret from env

```ts
export function loadConfig() {
  return { apiToken: process.env.KONNEKTOR_API_TOKEN ?? "" };
}
export function requireToken(token: string): void {
  if (!token) throw new Error(
    "Key not configured. In Claude Desktop, add it under " +
    "Settings → Connectors and restart."
  );
}
```

---

## Extending an existing connector

1. Check `KONTEXT.md`: which tools exist?
2. New use case → derive a new tool.
3. Implement it, update `KONTEXT.md`.
4. `npm run bundle minor` (new tool = minor bump).
5. Report the path to the new `.mcpb`.

The duties also apply to a one-line bugfix.

---

## Checklist before reporting "done"

- [ ] Every tool is justified by a confirmed use case
- [ ] `KONTEXT.md` current and complete
- [ ] `manifest.json` (0.3): all config fields described,
      secrets `"sensitive": true`
- [ ] Secret is read from env in `config.ts`, error case gives
      an understandable message
- [ ] Tool descriptions clear enough for correct use
- [ ] Files under 200 lines, TypeScript strict, no `any`
- [ ] **0 runtime dependencies** (`dependencies` in package.json
      empty; Node builtins only) — exception only with
      `allowRuntimeDeps` + justification in KONTEXT.md + sign-off
- [ ] `npm run bundle` ran through (incl. smoke test)
- [ ] Version was bumped (manifest.json + package.json match)
- [ ] Path to `<name>-v<version>.mcpb` reported to Bridge Builder

===== HOLDERBAUM WERKSTATT · FILE FULLY LOADED =====
