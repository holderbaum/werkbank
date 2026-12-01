#!/usr/bin/env node

import { readFileSync } from "node:fs";

import { serve, type Tool } from "./mcp.js";
import { loadConfig, requireToken } from "./config.js";

// Version from package.json — one source, does not drift from the version in
// manifest.json. package.json sits next to dist/ in the bundle.
const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8")
) as { version: string };

const config = loadConfig();

// One file per tool in ./tools/, registered here:
//   import { exampleTool } from "./tools/example.js";
const tools: Tool[] = [
  // exampleTool,
];

serve({
  name: "werkbank-CONNECTOR_NAME",
  version: pkg.version,
  tools,
  // Runs before every tool call and blocks with a clear message when the key
  // is missing. If the connector needs no key: remove this line.
  beforeCall: () => requireToken(config.apiToken),
});
