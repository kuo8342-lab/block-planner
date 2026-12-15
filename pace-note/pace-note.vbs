' Opens the Pace desktop note without a console window, and keeps it open:
' while %APPDATA%\PaceNote\keep-open exists (the note's "keep open" setting), the note is started again
' whenever it closes, crashes or is ended. Exit code 3 = another copy is open (or this one just updated itself
' and handed over): leave it to that copy's launcher, or, when it has none, wait here until it is gone.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
flag = sh.ExpandEnvironmentStrings("%APPDATA%") & "\PaceNote\keep-open"
cmd = "powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File """ & here & "\pace-note.ps1"""

' how many processes of this name run that file from this folder
Function Running(exe, file)
  Running = 0
  On Error Resume Next
  For Each p In GetObject("winmgmts:").ExecQuery("select CommandLine from Win32_Process where Name='" & exe & "'")
    If InStr(1, p.CommandLine & "", here & "\" & file, 1) > 0 Then Running = Running + 1
  Next
  On Error GoTo 0
End Function

wait = 2
Do
  t0 = Timer
  rc = sh.Run(cmd, 0, True)
  If Not fso.FileExists(flag) Then Exit Do
  If Not fso.FileExists(here & "\pace-note.ps1") Then Exit Do
  If rc = 3 Then
    If Running("wscript.exe", "pace-note.vbs") > 1 Then Exit Do
    Do While Running("powershell.exe", "pace-note.ps1") > 0
      WScript.Sleep 10000
    Loop
    wait = 2
  Else
    ran = Timer - t0
    If ran < 0 Then ran = ran + 86400
    If ran < 30 Then wait = wait * 2 Else wait = 2
    If wait > 120 Then wait = 120
    WScript.Sleep wait * 1000
  End If
  If Not fso.FileExists(flag) Then Exit Do
Loop
