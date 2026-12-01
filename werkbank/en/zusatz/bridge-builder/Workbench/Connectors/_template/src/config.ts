/**
 * Configuration from environment variables.
 *
 * Claude Desktop fills these variables from the `user_config` block of
 * manifest.json. Fields with "sensitive": true are stored encrypted in the
 * operating system's keychain — no plain text on disk, no terminal, no
 * hand-edited JSON file. At runtime the connector only sees the resolved
 * env variable.
 */

export interface Config {
  apiToken: string;
}

export function loadConfig(): Config {
  return {
    apiToken: process.env.CONNECTOR_API_TOKEN ?? "",
  };
}

/** Throws an understandable error when the key is missing. */
export function requireToken(token: string): void {
  if (!token) {
    throw new Error(
      "Key not set. In Claude Desktop, open Settings → Extensions " +
        "(or Settings → Desktop app → Extensions), enter the key for this " +
        "extension, then restart Claude."
    );
  }
}
