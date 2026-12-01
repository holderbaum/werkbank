/**
 * Konfiguration aus Umgebungsvariablen.
 *
 * Claude Desktop befüllt diese Variablen aus dem `user_config`-Block der
 * manifest.json. Felder mit "sensitive": true liegen verschlüsselt im
 * Schlüsselbund des Betriebssystems — kein Klartext auf der Platte, kein
 * Terminal, kein Eintrag in eine JSON-Datei von Hand. Der Konnektor sieht zur
 * Laufzeit nur die fertig aufgelöste env-Variable.
 */

export interface Config {
  apiToken: string;
}

export function loadConfig(): Config {
  return {
    apiToken: process.env.KONNEKTOR_API_TOKEN ?? "",
  };
}

/** Wirft eine verständliche Fehlermeldung, wenn der Schlüssel fehlt. */
export function requireToken(token: string): void {
  if (!token) {
    throw new Error(
      "Schlüssel nicht eingetragen. In Claude Desktop unter Einstellungen → Erweiterungen " +
        "(bzw. Einstellungen → Desktop-App → Erweiterungen) bei dieser Erweiterung den " +
        "Schlüssel eintragen, dann Claude neu starten."
    );
  }
}
