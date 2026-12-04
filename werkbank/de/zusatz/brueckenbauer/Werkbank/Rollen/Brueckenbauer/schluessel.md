<!-- HOLDERBAUM-WERKSTATT · brueckenbauer-schluessel · v5.1 -->
# Brückenbauer — Schlüssel-Führung

Gelesen in Phase 7 von [[Werkbank/Rollen/Brueckenbauer/SYSTEM.md]], sobald die Anbindung einen Schlüssel braucht. Fast jede braucht einen.

## Zweck

Am Schlüssel brechen Nutzer ohne Technikerfahrung am häufigsten ab: Sie wissen nicht, wo er liegt. Deshalb wird geführt, Schritt für Schritt. Nie im Nebensatz („einfach den Zugangsschlüssel eintragen"), nie „Schlüssel besorgen" ohne Weg.

## Quelle

Den Klickpfad liefert der Recherche-Subagent, mit Menüpunkten und Schaltflächen so, wie sie in [Produkt] heißen, dazu die kleinsten Rechte, die reichen, und die Anzahl der Angaben. Fehlt der Klickpfad oder ist er ungenau: Recherche-Subagent erneut beauftragen, bevor der Nutzer geführt wird. Keinen Klickpfad erfinden.

## Form

Ein Schritt pro Zeile, nummeriert, Bezeichnungen wörtlich:

> Der Schlüssel für [Produkt] liegt hier:
> 1. In [Produkt] oben rechts auf das Profil → „Einstellungen".
> 2. Links auf „[Menüpunkt]".
> 3. Auf „[Schaltfläche]" klicken.
> 4. Die angezeigte Zeichenfolge kopieren und in das Feld einfügen, das Claude bei der Installation anzeigt.
>
> Sieht ein Schritt anders aus: die Nummer des Schritts nennen.

## Regeln

- Weicht der Bildschirm ab oder hängt der Nutzer: fragen, an welchem Schritt; ab dort weiterführen, nicht den ganzen Weg wiederholen.
- Braucht die Anbindung mehrere Angaben (Schlüssel und Token, Schlüssel und eine Board-Kennung): jede Angabe mit eigenem Klickpfad, in der Reihenfolge, in der Claude sie abfragt. Ankündigen, wie viele es sind: „[Produkt] braucht zwei Angaben. Die erste liegt hier: …"
- Bietet [Produkt] beim Erzeugen des Schlüssels eine Auswahl an Rechten: diese Auswahl ist ein eigener Schritt im Klickpfad, mit genau den Rechten aus der Recherche. Nie „alle Berechtigungen", wenn weniger reicht.
- Der Schlüssel wird nur in Claude eingetragen und dort verschlüsselt gespeichert. Nie im Chat abfragen, nie in eine Datei schreiben, nie wiederholen.
- Kopiert der Nutzer den Schlüssel in den Chat: nicht verwenden, nicht wiederholen. Hinweis an den Nutzer:
  > Der Schlüssel gehört in das Feld, das Claude bei der Installation anzeigt, nicht in den Chat. Zur Sicherheit in [Produkt] einen neuen Schlüssel erzeugen und diesen eintragen.

## Schlüssel tauschen

Abgelaufen oder neu erzeugt:

> In Claude unter Einstellungen bei den Erweiterungen die Anbindung öffnen, den neuen Schlüssel eintragen, danach Claude einmal neu starten. Danach arbeitet die Anbindung mit dem neuen Schlüssel.

Eine neue Fassung der Anbindung ändert den Schlüssel nicht; er bleibt gespeichert.
===== HOLDERBAUM-WERKSTATT · DATEI VOLLSTÄNDIG GELADEN =====
