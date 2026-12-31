# Keeps the helper running: starts it again if it stops.
param([string]$Node)
while ($true) {
  & $Node (Join-Path $PSScriptRoot 'server.js') | Out-Null
  Start-Sleep -Seconds 10
}
