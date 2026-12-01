# Connector: werkbank-<product>

## Use cases

- [UC-1] <Who> wants <what>, so that <why>.

## Tools

| Tool | Use case | Description | Read/write |
|------|----------|-------------|------------|
| `tool-name` | UC-1 | What the tool does | Read |

## API reference

- **Base URL:** https://api.example.com/v1
- **Auth:** Bearer token | API key | session cookie
- **Secret:** as a `user_config` field in `manifest.json` with `"sensitive": true`. Claude Desktop stores it encrypted in the operating system's keychain; at runtime it arrives as an env variable (`src/config.ts`). No plain text on disk, no hand-written entry in a JSON file.
- **Rate limit:** [value]
- **Documentation:** [link]

## Building and delivering

From the workbench root, `<Zone>` = time zone from the workbench `CONTEXT.md`:

```
node Workbench/Connectors/bin/build-bundle.js werkbank-<product> --zone <Zone>         # patch bump
node Workbench/Connectors/bin/build-bundle.js werkbank-<product> minor --zone <Zone>   # new tool or feature
```

The build script builds in a temp copy and enforces: 0 runtime dependencies (the guard aborts if `dependencies` is not empty), clean staging (`dist/`, `package.json`, `manifest.json`, no `node_modules`), smoke test of the finished bundle (`initialize` + `tools/list` with at least one tool). Only then: version in `manifest.json` and `package.json`, `Workbench/Connectors/Deliverables/werkbank-<product>.mcpb`, line in `deliveries.log`, row in the register `Workbench/Roles/BridgeBuilder/connections.md`. Output and installation are handled by the Bridge Builder. Guide: [[Workbench/Roles/BridgeBuilder/build-guide.md]].

**Zero dependencies:** the MCP server lives in `src/mcp.ts` (own JSON-RPC stdio core, no `@modelcontextprotocol/sdk`). Connectors get by with Node built-ins (`fetch` for HTTP, `node:crypto` etc.). Exception (e.g. a native DB driver): set `"allowRuntimeDeps": true` in `package.json` AND give the reason here, otherwise the build script refuses the build.

## Status

- **Created:** YYYY-MM-DD
- **Last change:** YYYY-MM-DD
- **Status:** active

## Checklist

- [ ] Every tool is justified by a named use case
- [ ] CONTEXT.md is current and complete
- [ ] `manifest.json`: all config fields with understandable descriptions, secrets `"sensitive": true`
- [ ] Secret is read from env in `src/config.ts`, the error case gives an understandable message
- [ ] Tool descriptions clear enough for Claude
- [ ] Files under 200 lines, TypeScript strict, no `any`
- [ ] 0 runtime dependencies (`dependencies` in `package.json` is empty)
- [ ] Build script ran through (incl. smoke test), version was bumped
- [ ] Path and version reported to the Bridge Builder
