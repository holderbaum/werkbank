<!-- HOLDERBAUM-WERKSTATT · claude-md · v5.1 -->
# Werkbank

Dieser Ordner ist eine Werkbank. Ihre Anleitung ist die KONTEXT.md:

@KONTEXT.md

Vor der ersten Antwort — egal ob „hallo", Frage oder Auftrag:
1. Der KONTEXT.md oben vollständig folgen, insbesondere Rolle laden (§ Arbeitsmodus) — mit dem
   Read-Tool, nicht aus dem Gedächtnis.
2. macOS, Linux, Cowork: `TZ=<Zeitzone aus der KONTEXT.md> date '+%Y-%m-%d %H:%M %A %Z'` im Terminal aufrufen.
   Unter Windows stattdessen, in PowerShell: `$z='<Zeitzone aus der KONTEXT.md>'; $w=@{'Europe/Berlin'='W. Europe';'Europe/Vienna'='W. Europe';'Europe/Zurich'='W. Europe';'Europe/London'='GMT';'America/New_York'='Eastern'}[$z]; try{$t=[TimeZoneInfo]::FindSystemTimeZoneById($z)}catch{try{$t=[TimeZoneInfo]::FindSystemTimeZoneById($w+' Standard Time')}catch{$t=[TimeZoneInfo]::Local}}; [TimeZoneInfo]::ConvertTime([DateTimeOffset]::UtcNow,$t).ToString('yyyy-MM-dd HH:mm dddd zzz ')+$t.Id`
   Unter Windows gilt immer dieser PowerShell-Befehl, auch in Git Bash (dort liefert `date` ohne Fehlermeldung eine falsche Zeit). Shell `cmd.exe`: `powershell -NoProfile -Command "<Befehl>"`. Shell Git Bash: `powershell -NoProfile -Command - <<'PS'`, darunter `<Befehl>` und `PS` je in einer eigenen Zeile (`<Befehl>` = der PowerShell-Befehl darüber, unverändert).

Diese Datei kommt aus dem Paket holderbaum-werkbank und wird bei Updates ersetzt. Eigenes gehört in
die KONTEXT.md.
<!-- ===== HOLDERBAUM-WERKSTATT · DATEI VOLLSTÄNDIG GELADEN ===== -->
