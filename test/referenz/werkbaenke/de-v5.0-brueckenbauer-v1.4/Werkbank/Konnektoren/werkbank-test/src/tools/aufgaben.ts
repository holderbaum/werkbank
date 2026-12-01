import type { Tool } from "../mcp.js";

export const aufgabenTool: Tool = {
  definition: { name: "aufgaben-lesen", description: "Liest Aufgaben", inputSchema: { type: "object", properties: {} } },
  execute: () => ({ content: [{ type: "text", text: "[]" }] }),
};
