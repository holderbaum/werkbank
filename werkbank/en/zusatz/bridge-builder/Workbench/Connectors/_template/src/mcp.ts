// Dependency-free MCP server over stdio.
//
// MCP over stdio is newline-delimited JSON-RPC 2.0 — nothing more. This core
// fully replaces @modelcontextprotocol/sdk: the connector has zero runtime
// dependencies and runs on Node built-ins alone. The most common connector
// bug ("SDK missing from the bundle → server dies after initialize") cannot
// happen this way.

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
  /** Runs before every tool call. Throws e.g. when the key is missing. */
  beforeCall?: () => void;
}

interface RpcMessage {
  jsonrpc: "2.0";
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

// Fallback if the client sends no protocol version. Otherwise the version
// requested by the client is mirrored.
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
      return; // Ignore a broken line, never abort the protocol.
    }
    void handle(msg);
  });

  async function handle(msg: RpcMessage): Promise<void> {
    const { id, method } = msg;
    const isNotification = id === undefined; // Notifications are never answered.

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
            replyError(id, -32601, `Unknown method: ${method}`);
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
        content: [{ type: "text", text: `Unknown tool: ${name}` }],
        isError: true,
      };
    }
    try {
      options.beforeCall?.();
      return await tool.execute(args);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${text}` }], isError: true };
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
  // stdout is the protocol channel — NEVER use console.log here. Logs go
  // to stderr (console.error), otherwise the JSON stream breaks.
  process.stdout.write(JSON.stringify(msg) + "\n");
}
