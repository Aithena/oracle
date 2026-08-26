Option Explicit

Dim sh, fso, scriptDir, batPath

Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
batPath = fso.BuildPath(scriptDir, "autostart.bat")

sh.Run """" & batPath & """", 0, False
