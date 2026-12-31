// Every Windows command the helper can run. The scripts are fixed: values travel as JSON in an
// environment variable, never as part of the command, so a file name can't become a command.
import { execFile, spawn } from 'node:child_process';

const SCRIPTS = {
  folders: `
    $dl = (Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders').'{374DE290-123F-4565-9164-39C4925E467B}'
    if (-not $dl) { $dl = Join-Path $env:USERPROFILE 'Downloads' }
    $o = [ordered]@{ Desktop=[Environment]::GetFolderPath('Desktop'); Documents=[Environment]::GetFolderPath('MyDocuments');
      Downloads=[Environment]::ExpandEnvironmentVariables($dl); Pictures=[Environment]::GetFolderPath('MyPictures');
      Music=[Environment]::GetFolderPath('MyMusic'); Videos=[Environment]::GetFolderPath('MyVideos') }
    ConvertTo-Json $o`,
  status: `
    $os = Get-CimInstance Win32_OperatingSystem
    $d = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { [ordered]@{ drive=$_.DeviceID; freeGB=[math]::Round($_.FreeSpace/1GB,1); totalGB=[math]::Round($_.Size/1GB,1) } })
    $b = Get-CimInstance Win32_Battery | Select-Object -First 1
    $o = [ordered]@{ windows=$os.Caption; upHours=[math]::Round(((Get-Date)-$os.LastBootUpTime).TotalHours,1);
      memoryFreeGB=[math]::Round($os.FreePhysicalMemory/1MB,1); memoryTotalGB=[math]::Round($os.TotalVisibleMemorySize/1MB,1); disks=$d }
    if ($b) { $o.batteryPercent = $b.EstimatedChargeRemaining }
    ConvertTo-Json $o -Depth 4`,
  installedApps: `ConvertTo-Json @(Get-StartApps | ForEach-Object { [ordered]@{ name=$_.Name; id=$_.AppID } })`,
  openApps: `ConvertTo-Json @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | ForEach-Object {
      [ordered]@{ pid=$_.Id; name=$_.ProcessName; title=$_.MainWindowTitle } })`,
  openApp: `Start-Process explorer.exe -ArgumentList ('"shell:AppsFolder\\' + $a.id + '"'); '{}'`,
  openPath: `Invoke-Item -LiteralPath $a.path; '{}'`,
  openUrl: `Start-Process -FilePath $a.url; '{}'`,
  closeApp: `
    $n = 0
    foreach ($x in $a.pids) { $p = Get-Process -Id $x -ErrorAction SilentlyContinue
      if ($p -and $p.ProcessName -eq $a.name -and $p.CloseMainWindow()) { $n++ } }
    ConvertTo-Json @{ asked = $n }`,
  recycle: `
    Add-Type -AssemblyName Microsoft.VisualBasic
    $f = [Microsoft.VisualBasic.FileIO.FileSystem]
    if (Test-Path -LiteralPath $a.path -PathType Container) { $f::DeleteDirectory($a.path, 'OnlyErrorDialogs', 'SendToRecycleBin') }
    else { $f::DeleteFile($a.path, 'OnlyErrorDialogs', 'SendToRecycleBin') }
    '{}'`,
  mediaKey: `
    $w = New-Object -ComObject WScript.Shell
    for ($i = 0; $i -lt $a.times; $i++) { $w.SendKeys([string][char][int]$a.key) }
    '{}'`,
  lock: `Start-Process rundll32.exe -ArgumentList 'user32.dll,LockWorkStation'; '{}'`,
  shutdown: `
    & shutdown.exe $(if ($a.restart) { '/r' } else { '/s' }) /t ([int]$a.seconds)
    if ($LASTEXITCODE) { throw "Windows refused (code $LASTEXITCODE)." }
    '{}'`,
  cancelShutdown: `
    & shutdown.exe /a
    if ($LASTEXITCODE) { throw 'No shutdown was planned.' }
    '{}'`,
  // Waits a moment so the phone gets its answer before the PC goes to sleep.
  sleep: `Start-Sleep -Seconds 4; Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)`,
};

const PS = (process.env.SystemRoot || 'C:\\Windows') + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const command = (name) => {
  const script = `$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$a = $env:HOMEBRAIN_ARGS | ConvertFrom-Json
try { ${SCRIPTS[name]} } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }`;
  return ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
};

export function runWindows(name, args = {}) {
  if (!Object.hasOwn(SCRIPTS, name)) throw new Error('Unknown command ' + name);
  const options = { env: { ...process.env, HOMEBRAIN_ARGS: JSON.stringify(args) }, windowsHide: true };
  if (name === 'sleep') {
    spawn(PS, command(name), { ...options, detached: true, stdio: 'ignore' }).unref();
    return Promise.resolve({});
  }
  return new Promise((resolve, reject) => {
    execFile(PS, command(name), { ...options, timeout: 30000, maxBuffer: 8e6 }, (err, out, errText) => {
      if (err?.code === 'ENOENT') return reject(new Error('Windows PowerShell was not found.'));
      if (err) return reject(new Error(String(errText).trim().split('\n')[0] || 'Windows did not answer in time.'));
      try { resolve(out.trim() ? JSON.parse(out) : {}); } catch { reject(new Error('Windows gave an answer the helper could not read.')); }
    });
  });
}
