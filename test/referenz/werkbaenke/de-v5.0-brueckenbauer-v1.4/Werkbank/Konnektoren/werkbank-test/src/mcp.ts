// Zero-Dependency MCP-Server über stdio.
//
// WARUM: MCP über stdio ist newline-delimited JSON-RPC 2.0 — mehr nicht.
// Dieser Core ersetzt @modelcontextprotocol/sdk vollständig. Ergebnis: der
// Konnektor hat null Runtime-Dependencies und läuft allein mit Node-Builtins.
// Nebeneffekt: der häufigste Konnektor-Bug ("SDK fehlt im Bundle → Server
// stirbt nach initialize") kann nicht mehr existieren, weil es kein SDK gibt.

import { createInterface } from "node:readline";

export interface ToolContent {
  type: "text";
  text: string;
}

export interface ToolResult {
  content: ToolContent[];
  isError?: boolean;
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface Tool {
  definition: ToolDefinition;
  execute: (args: Record<string, unknown>) => Promise<ToolResult> | ToolResult;
}

export interface ServeOptions {
  name: string;
  version: string;
  tools: Tool[];
  /** Läuft vor jedem Tool-Aufruf. Wirft z.B., wenn der Schlüssel fehlt. */
  beforeCall?: () => void;
}

interface RpcMessage {
  jsonrpc: "2.0";
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

// Fallback, falls der Client keine Protokoll-Version schickt. Sonst wird die
// vom Client verlangte Version gespiegelt (die verhandeln wir mit).
const PROTOCOL_VERSION = "2025-06-18";

export function serve(options: ServeOptions): void {
  const byName = new Map(options.tools.map((t) => [t.definition.name, t]));

  const rl = createInterface({ input: process.stdin });
  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg: RpcMessage;
    try {
      msg = JSON.parse(trimmed) as RpcMessage;
    } catch {
      return; // Kaputte Zeile ignorieren, nie das Protokoll abbrechen.
    }
    void handle(msg);
  });

  async function handle(msg: RpcMessage): Promise<void> {
    const { id, method } = msg;
    const isNotification = id === undefined; // Notifications werden nie beantwortet.

    try {
      switch (method) {
        case "initialize":
          reply(id, {
            protocolVersion:
              (msg.params?.protocolVersion as string) ?? PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: { name: options.name, version: options.version },
          });
          return;
        case "notifications/initialized":
          return;
        case "ping":
          reply(id, {});
          return;
        case "tools/list":
          reply(id, { tools: options.tools.map((t) => t.definition) });
          return;
        case "tools/call":
          reply(id, await callTool(msg.params ?? {}));
          return;
        default:
          if (!isNotification) {
            replyError(id, -32601, `Unbekannte Methode: ${method}`);
          }
          return;
      }
    } catch (error) {
      if (!isNotification) {
        replyError(id, -32603, error instanceof Error ? error.message : String(error));
      }
    }
  }

  async function callTool(params: Record<string, unknown>): Promise<ToolResult> {
    const name = params.name as string;
    const args = (params.arguments as Record<string, unknown>) ?? {};
    const tool = byName.get(name);
    if (!tool) {
      return {
        content: [{ type: "text", text: `Unbekanntes Tool: ${name}` }],
        isError: true,
      };
    }
    try {
      options.beforeCall?.();
      return await tool.execute(args);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Fehler: ${text}` }], isError: true };
    }
  }
}

function reply(id: RpcMessage["id"], result: unknown): void {
  send({ jsonrpc: "2.0", id: id ?? null, result });
}

function replyError(id: RpcMessage["id"], code: number, message: string): void {
  send({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
}

function send(msg: unknown): void {
  // stdout ist der Protokollkanal — hier NIE console.log verwenden. Logs
  // gehören nach stderr (console.error), sonst ist der JSON-Stream korrupt.
  process.stdout.write(JSON.stringify(msg) + "\n");
}
