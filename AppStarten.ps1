# Wechselt automatisch in den Ordner, in dem dieses Skript liegt
Set-Location $PSScriptRoot

# 1. Node.js-Server unsichtbar starten und die Prozess-ID merken (Passe "server.js" an)
$nodeProcess = Start-Process -FilePath "node" -ArgumentList "src\server.js" -WindowStyle Hidden -PassThru

# 2. Kurz warten, bis der Server bereit ist
Start-Sleep -Seconds 2

# 3. Edge im App-Modus mit einem eigenen, temporären Profil starten (Passe Port "3000" an)
# Hinweis: Das eigene Profil sorgt dafür, dass PowerShell wirklich auf das Schließen dieses Fensters wartet.
$tempProfile = Join-Path $env:TEMP "EdgeNodeAppProfile"
Start-Process -FilePath "msedge" -ArgumentList "--app=http://127.0.0.1:3000", "--user-data-dir=`"$tempProfile`"" -Wait

# 4. Sobald das Edge-Fenster geschlossen wurde, wird genau dieser Node.js-Server beendet
if ($nodeProcess -and -not $nodeProcess.HasExited) {
    Stop-Process -Id $nodeProcess.Id -Force
}
