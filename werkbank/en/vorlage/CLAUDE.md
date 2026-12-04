<!-- HOLDERBAUM-WERKSTATT · claude-md · v5.1 -->
# Workbench

This folder is a workbench. Its manual is CONTEXT.md:

@CONTEXT.md

Before the first reply — whether "hi", a question or a task:
1. Follow CONTEXT.md above completely, in particular load a role (§ Working mode) — with the Read
   tool, not from memory.
2. macOS, Linux, Cowork: run `TZ=<time zone from CONTEXT.md> date '+%Y-%m-%d %H:%M %A %Z'` in the terminal.
   On Windows instead, in PowerShell: `$z='<time zone from CONTEXT.md>'; $w=@{'Europe/Berlin'='W. Europe';'Europe/Vienna'='W. Europe';'Europe/Zurich'='W. Europe';'Europe/London'='GMT';'America/New_York'='Eastern'}[$z]; try{$t=[TimeZoneInfo]::FindSystemTimeZoneById($z)}catch{try{$t=[TimeZoneInfo]::FindSystemTimeZoneById($w+' Standard Time')}catch{$t=[TimeZoneInfo]::Local}}; [TimeZoneInfo]::ConvertTime([DateTimeOffset]::UtcNow,$t).ToString('yyyy-MM-dd HH:mm dddd zzz ')+$t.Id`
   On Windows this PowerShell command always applies, in Git Bash too (there `date` gives a wrong time without an error). Shell `cmd.exe`: `powershell -NoProfile -Command "<command>"`. Shell Git Bash: `powershell -NoProfile -Command - <<'PS'`, below it `<command>` and `PS`, each on its own line (`<command>` = the PowerShell command above, unchanged).

This file comes from the package holderbaum-werkbank and is replaced on updates. Own content belongs
in CONTEXT.md.
<!-- ===== HOLDERBAUM WERKSTATT · FILE FULLY LOADED ===== -->
