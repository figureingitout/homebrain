# Installs the HomeBrain helper for the person signed in to Windows. Run it again to update.
# -Remove takes everything off except the saved data.
param([switch]$Remove, [switch]$NoPair)
$ErrorActionPreference = 'Stop'
$base = Join-Path $env:LOCALAPPDATA 'HomeBrain'
$app = Join-Path $base 'app'
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'HomeBrain'
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'HomeBrain helper.lnk'
$rule = 'HomeBrain helper (Tailscale only)'

function Stop-Helper {
  # Only the helper itself, found by its full path.
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='node.exe'" |
    Where-Object { $_.CommandLine -and ($_.CommandLine -like "*$app\helper\run.ps1*" -or $_.CommandLine -like "*$app\helper\server.js*") } |
    Sort-Object { $_.Name -ne 'powershell.exe' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
function As-Admin($text) {
  $code = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($text))
  $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList "-NoProfile -EncodedCommand $code"
  if ($p.ExitCode) { throw 'The firewall step did not work.' }
}

if ($Remove) {
  Stop-Helper
  if (Test-Path $startup) { Remove-Item $startup }
  if (Test-Path $menu) { Remove-Item $menu -Recurse }
  if (Test-Path $app) { Remove-Item $app -Recurse -Force }
  if (Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue) { As-Admin "Remove-NetFirewallRule -DisplayName '$rule'" }
  Write-Host "The HomeBrain helper was removed. Chat backups and the log are still in $base\data."
  exit
}

$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $node) { Write-Host 'Node.js is missing. Install the LTS version from https://nodejs.org, then run this again.'; exit 1 }
$v = [version]((& $node --version).TrimStart('v'))
if ($v -lt [version]'22.7') { Write-Host "Node.js $v is too old. Install the current LTS version from https://nodejs.org, then run this again."; exit 1 }

Write-Host 'Copying the helper...'
Stop-Helper
$from = Split-Path $PSScriptRoot -Parent
if (Test-Path $app) { Remove-Item $app -Recurse -Force }
New-Item -ItemType Directory -Force $app | Out-Null
Copy-Item (Join-Path $from 'helper') $app -Recurse
Copy-Item (Join-Path $from 'src') $app -Recurse
[IO.File]::WriteAllText("$app\package.json", '{"type":"module"}')

if (-not (Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue)) {
  Write-Host 'Letting your Tailscale devices reach the helper. Windows will ask you to allow this.'
  As-Admin "New-NetFirewallRule -DisplayName '$rule' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 11435 -RemoteAddress 100.64.0.0/10 -Profile Any"
}

$shell = New-Object -ComObject WScript.Shell
function Shortcut($path, $target, $arguments, $style) {
  $s = $shell.CreateShortcut($path); $s.TargetPath = $target; $s.Arguments = $arguments; $s.WindowStyle = $style; $s.WorkingDirectory = $app; $s.Save()
}
New-Item -ItemType Directory -Force $menu | Out-Null
$server = "$app\helper\server.js"
$run = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$app\helper\run.ps1`" -Node `"$node`""
Shortcut $startup 'powershell.exe' $run 7
Shortcut "$menu\Connect a phone to HomeBrain.lnk" $env:ComSpec "/c `"`"$node`" `"$server`" --pair & pause`"" 1
Shortcut "$menu\Turn PC control off.lnk" $env:ComSpec "/c `"`"$node`" `"$server`" --off & pause`"" 1
Shortcut "$menu\Turn PC control on.lnk" $env:ComSpec "/c `"`"$node`" `"$server`" --on & pause`"" 1
Start-Process powershell.exe -WindowStyle Hidden -ArgumentList $run

Start-Sleep -Seconds 4
if (-not (Get-NetTCPConnection -LocalPort 11435 -State Listen -ErrorAction SilentlyContinue)) {
  Write-Host 'The helper is installed but is not answering yet. Check that Tailscale is on.'
} else { Write-Host 'The helper is running. It starts by itself when you sign in to Windows.' }
if (-not $NoPair) { & $node $server --pair }
