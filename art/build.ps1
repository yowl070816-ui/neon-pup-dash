# Builds everything in game/art/ again with Blender 5.3. Three scripts run at a time: about four minutes in all.
param([string]$Blender = 'blender', [string[]]$Only = @(), [string]$Options = '')
$here = $PSScriptRoot
$work = @('letters.py', 'pup.py', 'props.py') + (0..5 | ForEach-Object { "shops.py -- $_ $Options" })
if ($Only.Count) { $work = $work | Where-Object { $item = $_; $Only | Where-Object { $item -like "$_*" } } }
$logs = Join-Path $here '..\out\art-logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$running = @()
foreach ($item in $work) {
  while (($running | Where-Object { -not $_.HasExited }).Count -ge 3) { Start-Sleep -Milliseconds 400 }
  $script, $rest = $item -split ' ', 2
  $log = Join-Path $logs (($item -replace '[^\w]+', '-') + '.log')
  $running += Start-Process $Blender -ArgumentList "-b --factory-startup -P `"$here\$script`" $rest" -RedirectStandardOutput $log -RedirectStandardError "$log.err" -PassThru -WindowStyle Hidden
}
$running | Wait-Process
if (-not $Only.Count -or $Only -contains 'pup.py' -or $Only -contains 'moves.py') { & $Blender -b --factory-startup -P "$here\moves.py" | Select-String 'bytes|Error' }
Get-ChildItem $logs | Select-String 'Traceback|Error:|bytes' | ForEach-Object { "$($_.Filename): $($_.Line)" }
