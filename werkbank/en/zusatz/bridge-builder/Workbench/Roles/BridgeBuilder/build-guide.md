<!-- HOLDERBAUM-WERKSTATT · bridge-builder-build-guide · v5.1 -->
# Build guide (build subagent)

Not for the user. Technical guide for the subagent the Bridge Builder ([[Workbench/Roles/BridgeBuilder/SYSTEM.md]]) tasks with the build. Complete together with [[Workbench/Roles/BridgeBuilder/environments.md]]; no further rule files are needed.

Report to the Bridge Builder: technically clear, short. The Bridge Builder translates for the user. Never directly to the user.

All paths relative to the workbench root (folder with the `CONTEXT.md`). Run commands from this folder.

---

## First: environment

Read and work through [[Workbench/Roles/BridgeBuilder/environments.md]]: determine environment (Cowork | Code) and operating system, choose the shell, check Node and set it up without admin rights if needed, check the network. Only then build.

## Principles (non-negotiable)

1. **Use case first.** Every tool covers exactly one use case confirmed by the Bridge Builder. No tool because the API offers it.
2. **Minimal toolset.** Smallest set of tools that reaches the goal. Extension only through new use cases. Dead wood goes.
3. **Secrets only via `user_config` with `"sensitive": true`.** Claude Desktop stores the value encrypted in the operating system's keychain and passes it through as an env variable at runtime. No secret in plain text in a file or code, no password manager CLI, no terminal secret, no hand-written entry in a JSON file.
4. **Delivery as one file.** Always an `.mcpb` bundle, installed via Claude Desktop. No `claude mcp add`, no configuration file by hand.
5. **0 runtime dependencies.** A connector runs on Node built-ins alone: `fetch`, `node:crypto`, `node:fs`, `node:readline` etc. The MCP protocol lives in `src/mcp.ts` (own JSON-RPC stdio core), no `@modelcontextprotocol/sdk`. `dependencies` in `package.json` is empty; dev tooling (typescript, @types/node) stays in `devDependencies` and is never shipped.
   Exception only for a hard binding that built-ins don't cover (e.g. a native DB driver): `"allowRuntimeDeps": true` in `package.json` AND a reason in the connector's `CONTEXT.md`, approval from the Bridge Builder. Without both the build script refuses the build.

## The four duties (on every build, even a one-line bugfix)

**1 — Build it yourself.** With the build script (§ Building). Never ask someone else to build. If a prerequisite is missing, it is set up per `environments.md`.

**2 — Bump the version.** The build script raises the version (default `patch`, `minor` for a new tool or feature) and writes it to `manifest.json` and `package.json` only after a passed smoke test. Claude Desktop recognizes updates only by the version number. No bump by hand. First build of a new connector (no log entry, no deliverable): call without a build type; the version stays `1.0.0` from the template, output `… v1.0.0 (first build)`.

**3 — Report path and version.** Result: `Workbench/Connectors/Deliverables/<name>.mcpb` (file name without version, every build replaces the file). Report to the Bridge Builder:
- `done — path: <absolute path to the .mcpb> — version: <X.Y.Z> — environment: <Cowork|Code> — operating system: <win32|darwin|linux|unknown>`
- or `problem — <what> — <error message or unreachable site>`

Output to the user and the installation route are handled by the Bridge Builder. The row in the register ([[Workbench/Roles/BridgeBuilder/connections.md]]) is written by the build script; enter nothing by hand.

**4 — Never build on a taken version.** The build script keeps `deliveries.log` per connector (lines `YYYY-MM-DD HH:MM vX.Y.Z`) and refuses the build if the target version is listed there. It writes to the log only after a passed smoke test. A stop is a finding, not a script error: an earlier build was not written back. Then set `manifest.json` and `package.json` to the highest version in the log and build again. `--force` only after explicit approval by the Bridge Builder; consequence see § Building. Always report the final version; the build script enters it in the register.

Restart rule: installing or updating an `.mcpb` is active immediately, including the key asked for during installation. Only a later change of the settings (key, target folder, IDs) needs a restart of Claude Desktop; that is why the error message in `config.ts` names the restart.

## Building

Call from the workbench root:

```
node Workbench/Connectors/bin/build-bundle.js <name> [patch|minor|major|x.y.z] --zone <Zone>
```

- `<name>`: folder name of the connector under `Workbench/Connectors/`.
- Build type: `patch` (default except for the first build: bug fix, small change); `minor` (new tool or feature); `major` (tool removed or renamed, new required field in `user_config`); `x.y.z` (fixed version; never lower than the highest version in the log).
- `--zone`: time zone from the workbench `CONTEXT.md` (line `**Time zone:** <Zone>`), e.g. `Europe/Berlin`. Required; without `--zone` the script aborts. Applies to the timestamps in `deliveries.log`.
- `--force`: builds despite a taken version. Only after approval (duty 4). Consequence: a second, different bundle with the same version number and a duplicate log line; Claude does not recognize it as an update, an installed version stays. The script warns with `⚠ … (--force): same version number …`. Only for a build that was never delivered; otherwise bump higher.
- `--register --zone <Zone>` (without `<name>` and bump): builds nothing; `--zone` is required here too. Unpacks every deliverable, checks it (`tools/list`, 20 s) and rewrites the register. Only when the Bridge Builder asks for it (⚠ in the register, register without marker section). Report: the line `✓ Register: …` from the output.
- The script reports network errors during npm/npx as `✗ Network: <host> not reachable (<code>, during <command>).` `<host>` is the site for the report per `environments.md` § 4.

The script builds in a temp copy: mirror sources into the temp directory, install dev tooling there, compile, 0-dependencies guard, clean staging (`dist/`, `package.json`, `manifest.json`, no `node_modules`), pack with `@anthropic-ai/mcpb`, unpack the bundle and smoke test (`initialize` + `tools/list` with at least one tool, 20 s timeout). Only then: write the version, replace the deliverable, append the log line, write the row in the register (only between the markers `REGISTER:START`/`REGISTER:END`; text outside stays). The temp directory is removed even on error. No `node_modules` is created in the connector folder.

The build script is the only delivery route. Never `mcpb pack` directly. Smoke test red: deliver nothing, report the error.

**Migrating existing connectors.** If a connector's `package.json` still has `"bundle": "../bin/build-bundle.sh"`, switch it to `"bundle": "node ../bin/build-bundle.js"` on the next build. `build-bundle.sh` stays in place, is not deleted and no longer called. Building always goes through the direct call above.

## Sequence for a new connector

1. **Research the API** (or use the research subagent's result): auth type, core resources, operations, rate limits.
2. **Copy the template:** `Workbench/Connectors/_template/` → `Workbench/Connectors/<name>/`. Naming rule: `<name>` is `werkbank-<product>` (e.g. `werkbank-trello`); folder name, `name` in `manifest.json` and a set `display_name` are identical, otherwise the build script aborts. `src/mcp.ts` normally stays unchanged; only tools are registered.
3. **Implement:**
   - `CONTEXT.md`: use cases, toolset, API reference, status.
   - `manifest.json`: `manifest_version` 0.3, `user_config` fields, secrets `"sensitive": true`.
   - `src/config.ts`: secret and configuration from env.
   - `src/tools/*.ts`: one file per tool, exporting a `Tool` object (`{ definition, execute }`, type from `../mcp.js`). HTTP with the built-in `fetch`.
   - `src/index.ts`: import tools, register them in `serve({...})`, version from `package.json`.
   Code rules: TypeScript strict, no `any`, files under 200 lines, comments only for the why. No new npm packages; check built-ins first.
4. **Build** (§ Building) without a build type: the first build gives `1.0.0`. The empty template fails the smoke test.
5. **Report path and version** (duty 3).

## Extending an existing connector

1. Read the connector's `CONTEXT.md`: which tools exist.
2. New use case → new tool.
3. Implement, update `CONTEXT.md`, switch `scripts.bundle` if needed (§ Building).
4. Build with `minor`.
5. Report path and version.

## Errors that used to break connectors

1. **SDK or `node_modules` missing from the bundle** → server dies after `initialize`. Structurally ruled out with 0 dependencies; the core sits in the bundle as `dist/mcp.js`. The smoke test checks it anyway.
2. **devDependencies in the bundle** → huge, error-prone. Staging contains no `node_modules`; `.mcpbignore` excludes it as well.

Both hold only when building via the build script.

## manifest.json — reference (manifest_version 0.3)

```json
{
  "manifest_version": "0.3",
  "name": "werkbank-<product>",
  "version": "1.0.0",
  "description": "<description>",
  "author": { "name": "<name of the user or the company>" },
  "server": {
    "type": "node",
    "entry_point": "dist/index.js",
    "mcp_config": {
      "command": "node",
      "args": ["${__dirname}/dist/index.js"],
      "env": {
        "CONNECTOR_API_TOKEN": "${user_config.api_token}"
      }
    }
  },
  "user_config": {
    "api_token": {
      "type": "string",
      "title": "API key",
      "description": "The service's key",
      "required": true,
      "sensitive": true
    }
  },
  "license": "MIT"
}
```

One `user_config` field per entry the user makes during installation (number from the research), in the order of the key guidance; two secret entries (e.g. Trello: key and token) are two fields with `"sensitive": true`. Non-sensitive fields (board_id, project_id, URLs): further `user_config` fields with `"sensitive": false`, passed through in `server.mcp_config.env`. `title` and `description` of every field in everyday language; the user sees them during installation.

`package.json` must go into the bundle (the server reads its version from it). Do not add it to `.mcpbignore`.

## src/mcp.ts — zero-dep core (background)

Replaces the SDK. Reads JSON-RPC 2.0 line by line from stdin, answers `initialize`, `tools/list`, `tools/call`, `ping`; notifications (`notifications/initialized`) stay unanswered. Everything on stdout is protocol: never `console.log`, logs go to stderr. Leave unchanged for normal builds. If the file is changed (e.g. a new MCP method): still 0 dependencies, built-ins only.

Tool example:

```ts
import type { Tool } from "../mcp.js";

export const exampleTool: Tool = {
  definition: {
    name: "example",
    description: "What the tool does — clear enough for Claude to use it correctly.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
    },
  },
  execute: async (args) => {
    const res = await fetch("https://api.example.com/...", {
      headers: { Authorization: `Bearer ${process.env.CONNECTOR_API_TOKEN}` },
    });
    return { content: [{ type: "text", text: await res.text() }] };
  },
};
```

## src/config.ts — secret from env

```ts
export function loadConfig() {
  return { apiToken: process.env.CONNECTOR_API_TOKEN ?? "" };
}
export function requireToken(token: string): void {
  if (!token) throw new Error(
    "Key not set. In Claude Desktop, under Settings → Extensions, " +
    "enter the key for this connection and restart Claude Desktop."
  );
}
```

## Checklist before "done"

- [ ] Every tool justified by a confirmed use case
- [ ] The connector's `CONTEXT.md` up to date
- [ ] `manifest.json` (0.3): all fields described, secrets `"sensitive": true`
- [ ] Secret read from env in `config.ts`, error case with an understandable message
- [ ] Tool descriptions clear enough for correct use
- [ ] Files under 200 lines, TypeScript strict, no `any`
- [ ] 0 runtime dependencies (exception only with `allowRuntimeDeps` + reason + approval)
- [ ] `scripts.bundle` points to `node ../bin/build-bundle.js`
- [ ] Build script ran through, smoke test green
- [ ] Version bumped (`manifest.json` and `package.json` equal), log line written
- [ ] Output "Register updated" present
- [ ] Report with path, version, environment, operating system to the Bridge Builder
===== HOLDERBAUM WERKSTATT · FILE FULLY LOADED =====
