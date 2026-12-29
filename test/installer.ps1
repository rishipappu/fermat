# Installs an older Fermat and then this one over it, on real Windows, by pressing the installer's own buttons.
# Usage: installer.ps1 <older setup> <new setup> <new version>
# It installs and removes Fermat for real, so only run it on a computer you can throw away, such as a CI machine.
param([string]$Old, [string]$New, [string]$Version)
$ErrorActionPreference = 'Stop'

Add-Type @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class Win {
  delegate bool Each(IntPtr window, IntPtr extra);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr extra);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Each each, IntPtr extra);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr a, IntPtr b);
  static string Text(IntPtr window) {
    var text = new StringBuilder(1024);
    GetWindowText(window, text, 1024);
    return text.ToString();
  }
  /* the visible words in each of a process's windows */
  public static string Read(int id) {
    var all = new StringBuilder();
    EnumWindows((window, _) => {
      uint owner;
      GetWindowThreadProcessId(window, out owner);
      if (owner != id || !IsWindowVisible(window)) return true;
      all.AppendLine("[" + Text(window) + "]");
      EnumChildWindows(window, (child, __) => {
        if (IsWindowVisible(child) && Text(child) != "") all.AppendLine(Text(child));
        return true;
      }, IntPtr.Zero);
      return true;
    }, IntPtr.Zero);
    return all.ToString();
  }
  public static void Command(IntPtr window, int id) { PostMessage(window, 0x111, (IntPtr)id, IntPtr.Zero); }
}
'@

$key = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\0798cccb-3277-5864-bdcf-082f180afd90'
$notes = "$env:APPDATA\fermat\library\notes.json"

function Check($what, $ok) {
  if (!$ok) { throw "Failed: $what" }
  Write-Host "ok - $what"
}
function Installed($hive) { (Get-ItemProperty "${hive}:\$key" -ErrorAction SilentlyContinue).DisplayVersion }
function RunSilently($file, $arguments) {
  $process = Start-Process $file $arguments -PassThru -Wait
  Check "$(Split-Path $file -Leaf) $arguments finishes" ($process.ExitCode -eq 0)
}
function WaitFor($process, $words) {
  for ($i = 0; $i -lt 240; $i++) {
    if ($process.HasExited) { throw "The installer closed before it said '$words'" }
    $text = [Win]::Read($process.Id)
    if ($text.Contains($words)) { return $text }
    Start-Sleep -Milliseconds 500
  }
  throw "The installer never said '$words'. It says:`n$text"
}
function Update($oldVersion) {
  $process = Start-Process $New -PassThru
  $text = WaitFor $process 'Update Fermat'
  Check 'the first page names both versions' $text.Contains("Version $Version will replace version $oldVersion.")
  $process.Refresh()
  $window = $process.MainWindowHandle
  [Win]::Command($window, 1)
  $text = WaitFor $process 'Where should your work go?'
  $books = "$([Environment]::GetFolderPath('MyDocuments'))\Fermat"
  $labs = "$([Environment]::GetFolderPath('MyDocuments'))\Fermat Labs"
  Check 'it suggests a books folder outside the program' $text.Contains($books)
  Check 'it suggests a labs folder beside the books' $text.Contains($labs)
  [Win]::Command($window, 1)
  $text = WaitFor $process 'Fermat is ready'
  Check 'the last page names the books folder' $text.Contains("Your books folder is $books.")
  $answer = [IO.File]::ReadAllText("$env:APPDATA\Fermat\books-folder.txt", [Text.Encoding]::Unicode)
  Check 'the books folder is kept for the app' ($answer -eq $books)
  Check 'the last page names the labs folder' $text.Contains("Your labs folder is $labs.")
  $answer = [IO.File]::ReadAllText("$env:APPDATA\Fermat\labs-folder.txt", [Text.Encoding]::Unicode)
  Check 'the labs folder is kept for the app' ($answer -eq $labs)
  Check 'the last page says the old version is gone' $text.Contains("Version $oldVersion is gone")
  [Win]::Command($window, 2)
  Check 'the installer closes' $process.WaitForExit(20000)
}

New-Item -ItemType Directory -Force (Split-Path $notes) | Out-Null
Set-Content $notes '["a saved note"]'

Write-Host "`nAn older version installed for one person, in a folder they chose"
RunSilently $Old '/S /D=C:\Books\Fermat'
Check 'the older version is there' ((Installed HKCU) -eq '0.0.1')
Set-Content 'C:\Books\Fermat\left-behind.txt' 'from the older version'
Update '0.0.1'
Check 'the new version is listed in Windows' ((Installed HKCU) -eq $Version)
$classes = 'HKCU:\Software\Classes'
Check '.flab points to its ProgID' ((Get-Item "$classes\.flab").GetValue('') -eq 'Fermat.Lab.1')
Check 'the ProgID has a name' ((Get-Item "$classes\Fermat.Lab.1").GetValue('') -eq 'Fermat lab')
Check 'the ProgID has an icon' (Test-Path (Get-Item "$classes\Fermat.Lab.1\DefaultIcon").GetValue(''))
Check 'the ProgID opens Fermat' ((Get-Item "$classes\Fermat.Lab.1\shell\open\command").GetValue('') -eq '"C:\Books\Fermat\Fermat.exe" "%1"')
Check 'it stays in the same folder' (Test-Path 'C:\Books\Fermat\Fermat.exe')
Check 'the older files are gone' (!(Test-Path 'C:\Books\Fermat\left-behind.txt'))
Check 'there is no second copy' (!(Test-Path "$env:LOCALAPPDATA\Programs\Fermat"))
Check 'notes are kept' ((Get-Content $notes) -eq '["a saved note"]')

RunSilently 'C:\Books\Fermat\Uninstall Fermat.exe' '/S /currentuser _?=C:\Books\Fermat'
Check 'uninstalling removes it' (!(Installed HKCU) -and !(Test-Path 'C:\Books\Fermat\Fermat.exe'))
Check 'uninstalling keeps notes' (Test-Path $notes)
Check 'uninstalling removes the ProgID' (!(Test-Path "$classes\Fermat.Lab.1") -and !(Test-Path "$classes\Applications\Fermat.exe"))

Write-Host "`nAn older version installed for everyone"
RunSilently $Old '/S /allusers'
Check 'the older version is there' ((Installed HKLM) -eq '0.0.1')
Update '0.0.1'
Check 'the older version is gone' (!(Installed HKLM) -and !(Test-Path "$env:ProgramFiles\Fermat\Fermat.exe"))
Check 'the new version is listed in Windows' ((Installed HKCU) -eq $Version)
Check 'the new version is there' (Test-Path "$env:LOCALAPPDATA\Programs\Fermat\Fermat.exe")
Check 'the desktop shortcut is there' (Test-Path "$([Environment]::GetFolderPath('Desktop'))\Fermat.lnk")
Check 'notes are kept' ((Get-Content $notes) -eq '["a saved note"]')
