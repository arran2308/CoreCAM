# Installs CoreCAM on a real Windows computer the way Group Policy does, uses it, upgrades an old copy and removes it.
param([string]$Version)
$ErrorActionPreference = 'Stop'
$failed = 0
function Check($ok, $what) { if ($ok) { "ok    $what" } else { "FAIL  $what"; $script:failed++ } }
function Msi($arguments, $expect = 0) { # runs the installer, and shows its log if the result is a surprise
  $code = (Start-Process msiexec -ArgumentList "$arguments /l*v `"$PWD\install.log`"" -Wait -PassThru).ExitCode
  if (($code -eq 0) -ne ($expect -eq 0)) { Write-Host "      msiexec $arguments gave $code"; Get-Content install.log -Tail 60 | Write-Host }
  $code
}
function Installed { @(Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object DisplayName -eq 'CoreCAM') }
function Ask($path, $options = @{}) { Invoke-WebRequest "http://127.0.0.1:47821$path" -UseBasicParsing -SkipHttpErrorCheck -TimeoutSec 5 @options }
function Picture($name) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object Drawing.Bitmap $b.Width, $b.Height
  try { [Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save("$PWD\$name.png") } catch { "no picture: $_" }
}
$msi = (Get-ChildItem -Recurse "release\CoreCAM-$Version-x64.msi" | Select-Object -First 1).FullName
$program = "$env:ProgramFiles\CoreCAM\CoreCAM.exe"
$menu = "$env:ProgramData\Microsoft\Windows\Start Menu\Programs"

# The same installer with a lower version number stands in for an old copy.
$folder = (Get-ChildItem -Recurse release -Filter 'CoreCAM-*-Windows.zip' | Select-Object -First 1).FullName
Expand-Archive $folder unpacked
$exe = (Get-ChildItem -Recurse unpacked -Filter CoreCAM.exe).FullName; $guide = (Get-ChildItem -Recurse unpacked -Filter *.pdf).FullName; $old = "$PWD\old.msi"
python win/msi/package.py 2.9.9 $exe $guide $old
Check ((Msi "/i `"$old`" /qn") -eq 0) 'an older version installs'
Check ((Msi "/i `"$msi`" /qn") -eq 0) "version $Version installs over it"
$now = Installed
Check ($now.Count -eq 1 -and $now[0].DisplayVersion -eq $Version) "only $Version is installed ($($now.DisplayVersion -join ', '))"
Check ((Get-Item $program).VersionInfo.ProductVersion -like "$Version*") 'the program is the new one'
Check ((Msi "/i `"$old`" /qn" 1) -ne 0) 'an old version will not replace it'
foreach ($f in "$menu\CoreCAM.lnk", "$menu\CoreCAM Guide.lnk", "$env:PUBLIC\Desktop\CoreCAM.lnk", "$env:ProgramFiles\CoreCAM\CoreCAM Guide.pdf") { Check (Test-Path $f) $f }
Check ((New-Object -ComObject WScript.Shell).CreateShortcut("$menu\CoreCAM.lnk").TargetPath -eq $program) 'the shortcut opens the program'

# settings deployed by IT, and the program itself
New-Item -ItemType Directory -Force "$env:ProgramData\CoreCAM" | Out-Null
'{"v":3,"stamp":1,"machines":{}}' | Set-Content "$env:ProgramData\CoreCAM\settings.json" -Encoding utf8BOM
Start-Process $program
$alive = ''; foreach ($n in 1..40) { try { $alive = (Ask '/cc-alive').Content; break } catch { Start-Sleep -Milliseconds 500 } }
if ($alive -is [byte[]]) { $alive = [Text.Encoding]::UTF8.GetString($alive) }
Check ($alive -eq "corecam $Version") "CoreCAM is running: $alive"
Start-Sleep 12
Check (@(Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | Where-Object CommandLine -match '--app=http://127.0.0.1:47821').Count -gt 0) 'its window is open'
Picture 'windows-app'
Check ((Ask '/site-settings.json').StatusCode -eq 200) 'deployed settings are read'
$page = (Ask '/').Content
Check ($page -match '__ccToken="(\w+)"') 'the page is served'
$token = $Matches[1]

# save through the real Windows folder chooser
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class Win {
  delegate bool Each(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Each e, IntPtr p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int p);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static IntPtr Dialog(int process) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, p) => { int o; GetWindowThreadProcessId(h, out o); var s = new StringBuilder(99); GetClassName(h, s, 99); if (o == process && s.ToString() == "#32770") { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
  public static string Text(IntPtr d) { var all = new StringBuilder(); EnumChildWindows(d, (h, p) => { var s = new StringBuilder(300); GetWindowText(h, s, 300); if (s.Length > 0) all.Append(s + " | "); return true; }, IntPtr.Zero); return all.ToString(); }
}
'@
$pidNow = (Get-Process CoreCAM | Select-Object -First 1).Id
function Save($press) {
  $job = Start-ThreadJob { param($t) Invoke-WebRequest 'http://127.0.0.1:47821/api/save' -Method Post -Headers @{ 'X-CC-Token' = $t } -Body '{"files":[{"filename":"test_1of1_5mm.nc","data":"G21\nM2\n"}]}' -UseBasicParsing | ForEach-Object Content } -ArgumentList $token
  $d = [IntPtr]::Zero; foreach ($n in 1..40) { $d = [Win]::Dialog($pidNow); if ($d -ne [IntPtr]::Zero) { break }; Start-Sleep -Milliseconds 250 }
  if ($d -eq [IntPtr]::Zero) { return 'no folder chooser appeared' }
  Start-Sleep 2; $script:words = [Win]::Text($d); if ($press -eq 1) { Picture 'windows-chooser' }
  [Win]::PostMessage($d, 0x111, [IntPtr]$press, [IntPtr]::Zero) | Out-Null
  $a = $job | Wait-Job -Timeout 20 | Receive-Job; if ($a -is [byte[]]) { $a = [Text.Encoding]::UTF8.GetString($a) }; $a
}
$answer = Save 2
Check ($answer -match '"cancel":true') "cancelling the folder chooser: $answer"
"      the chooser says: $words"
$answer = Save 1
Check ($answer -match '"ok":true') "choosing a folder: $answer"
if ($answer -match '"ok":true') { $where = ($answer | ConvertFrom-Json).folder; Check ((Get-Content "$where\test_1of1_5mm.nc" -Raw) -eq "G21`nM2`n") "the file is in $where"; $again = Save 1; Check (($again | ConvertFrom-Json).folder -eq $where) 'the chooser opens at the last folder' }
$before = @(Get-Process CoreCAM).Count; Start-Process $program -Wait; Check (@(Get-Process CoreCAM).Count -eq $before) 'opening it again does not start a second copy'

Get-Process CoreCAM, msedge -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Check ((Msi "/x `"$msi`" /qn") -eq 0) 'it uninstalls'
Check (-not (Test-Path $program) -and -not (Test-Path "$menu\CoreCAM.lnk") -and (Installed).Count -eq 0) 'and leaves nothing behind'
Check ((Msi "/i `"$msi`" DESKTOP_SHORTCUT=0 /qn") -eq 0 -and (Test-Path $program) -and -not (Test-Path "$env:PUBLIC\Desktop\CoreCAM.lnk")) 'the desktop shortcut can be left out'
Check ((Msi "/x `"$msi`" /qn") -eq 0) 'it uninstalls again'
Check ((Msi "/jm `"$msi`" /qn") -eq 0) 'it can be advertised, as Group Policy does'
if ($failed) { "$failed failed"; exit 1 }
'ALL PASS'
