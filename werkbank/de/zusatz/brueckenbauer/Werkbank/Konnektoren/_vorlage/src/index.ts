#!/usr/bin/env node

import { readFileSync } from "node:fs";

import { serve, type Tool } from "./mcp.js";
import { loadConfig, requireToken } from "./config.js";

// Version aus package.json — eine Quelle, driftet nicht von der Version in
// manifest.json ab. package.json liegt im Bundle neben dist/.
const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8")
) as { version: string };

const config = loadConfig();

// Je Tool eine Datei in ./tools/ und hier registrieren:
//   import { beispielTool } from "./tools/beispiel.js";
const tools: Tool[] = [
  // beispielTool,
];

serve({
  name: "werkbank-KONNEKTOR_NAME",
  version: pkg.version,
  tools,
  // Läuft vor jedem Tool-Aufruf und blockt mit klarer Meldung, wenn der
  // Schlüssel fehlt. Braucht der Konnektor keinen Schlüssel: Zeile entfernen.
  beforeCall: () => requireToken(config.apiToken),
});
