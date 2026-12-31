# Run it in PowerShell: irm https://raw.githubusercontent.com/figureingitout/homebrain/claude/pc-watch/helper/check-pc.ps1 | iex
# Downloads HomeBrain's code to a temporary folder and runs its read-only check. Installs and changes nothing.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$report = Join-Path $env:USERPROFILE 'Downloads\HomeBrain check.txt'
$temp = Join-Path ([IO.Path]::GetTempPath()) ('homebrain-check-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$lines = New-Object System.Collections.Generic.List[string]
function Say($text) { Write-Host $text; $lines.Add([string]$text) }
try {
  Say 'HomeBrain check. Nothing is installed or changed.'
  try { foreach ($g in Get-CimInstance Win32_VideoController) { Say ('Graphics: ' + $g.Name) } } catch { Say ('Graphics: FAILED, ' + $_.Exception.Message) }
  $smi = Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue
  if ($smi) { foreach ($l in & $smi.Source --query-gpu=name,memory.total --format=csv,noheader) { Say ('Graphics memory: ' + $l) } }
  $node = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $node) { Say 'Node.js: MISSING. The rest of the check needs it.' }
  else {
    $v = (& $node.Source --version).TrimStart('v')
    Say ('Node.js: ' + $v)
    if ([version]$v -lt [version]'22.7') { Say 'Node.js: TOO OLD. HomeBrain needs 22.7 or later.' }
    else {
      [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
      New-Item -ItemType Directory $temp | Out-Null
      $zip = Join-Path $temp 'code.zip'
      $from = 'https://codeload.github.com/figureingitout/homebrain/zip/refs/heads/'
      try { Invoke-WebRequest -UseBasicParsing ($from + 'claude/pc-watch') -OutFile $zip } catch { Invoke-WebRequest -UseBasicParsing ($from + 'main') -OutFile $zip }
      Add-Type -AssemblyName System.IO.Compression.FileSystem
      [IO.Compression.ZipFile]::ExtractToDirectory($zip, $temp)
      $code = (Get-ChildItem $temp -Directory | Select-Object -First 1).FullName
      foreach ($f in 'install.ps1', 'run.ps1') {
        $problems = $null
        [void][Management.Automation.Language.Parser]::ParseFile("$code\helper\$f", [ref]$null, [ref]$problems)
        Say ($f + ': ' + $(if ($problems) { 'FAILED, ' + $problems[0].Message } else { 'reads correctly' }))
      }
      # Messages on the error stream must not end the check.
      $ErrorActionPreference = 'Continue'
      [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
      & $node.Source --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "$code\helper\check-pc.js" 2>&1 | ForEach-Object { Say "$_" }
    }
  }
} catch { Say ('The check stopped: ' + $_.Exception.Message) }
finally {
  if (Test-Path $temp) { Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue }
  [IO.File]::WriteAllLines($report, $lines)
}
try { Set-Clipboard -Value ($lines -join "`r`n") } catch { }
Write-Host "`nDone. The report is copied, so you can paste it to Claude. It is also in Downloads, called `"HomeBrain check.txt`"."
Start-Process notepad.exe "`"$report`""
