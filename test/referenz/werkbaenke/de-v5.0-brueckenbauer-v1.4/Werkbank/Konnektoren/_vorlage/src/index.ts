#!/usr/bin/env node

import { readFileSync } from "node:fs";

import { serve, type Tool } from "./mcp.js";
import { loadConfig, requireToken } from "./config.js";

// Version aus package.json — single source of truth, driftet nicht von der
// manifest-Version. package.json wird mit ins Bundle gepackt.
const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8")
) as { version: string };

const config = loadConfig();

// Pro Tool ein File in ./tools/ und hier registrieren:
//   import { beispielTool } from "./tools/beispiel.js";
const tools: Tool[] = [
  // beispielTool,
];

serve({
  name: "werkbank-KONNEKTOR_NAME",
  version: pkg.version,
  tools,
  // Läuft vor jedem Tool-Aufruf — blockt mit klarer Meldung, wenn der
  // Schlüssel fehlt. Braucht der Konnektor kein Secret: Zeile entfernen.
  beforeCall: () => requireToken(config.apiToken),
});
