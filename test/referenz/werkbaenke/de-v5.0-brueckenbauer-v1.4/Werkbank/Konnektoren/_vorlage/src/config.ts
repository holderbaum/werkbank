/**
 * Konfiguration aus Umgebungsvariablen.
 *
 * Claude Desktop befüllt diese Variablen aus dem `user_config`-Block der
 * manifest.json. Felder mit "sensitive": true werden dabei verschlüsselt
 * im OS-Keychain abgelegt — kein Klartext-Secret auf der Festplatte, kein
 * 1Password, kein Terminal. Der Konnektor sieht zur Laufzeit nur die
 * fertig aufgelöste env-Variable.
 */

export interface Config {
  apiToken: string;
}

export function loadConfig(): Config {
  return {
    apiToken: process.env.KONNEKTOR_API_TOKEN ?? "",
  };
}

/** Wirft eine verständliche Fehlermeldung, wenn das Token fehlt. */
export function requireToken(token: string): void {
  if (!token) {
    throw new Error(
      "API-Token nicht konfiguriert. In Claude Desktop unter " +
        "Einstellungen → Connectors das Token hinterlegen und Claude Desktop neu starten."
    );
  }
}
