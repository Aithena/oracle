Option Explicit

Const PREFERRED_PORT = 18803
Const PORT_SPAN = 50
Const READY_ATTEMPTS = 180
Const READY_SLEEP_MS = 500

Dim sh, fso, root, port, i

Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
sh.CurrentDirectory = root

Function IsHealthy(p)
  On Error Resume Next
  Dim req
  Set req = CreateObject("MSXML2.XMLHTTP")
  req.Open "GET", "http://127.0.0.1:" & p & "/api/health", False
  req.Send
  IsHealthy = (Err.Number = 0 And req.Status = 200)
  Err.Clear
  On Error GoTo 0
End Function

Function FindHealthyPort()
  Dim p
  For p = PREFERRED_PORT To PREFERRED_PORT + PORT_SPAN - 1
    If IsHealthy(p) Then
      FindHealthyPort = p
      Exit Function
    End If
  Next
  FindHealthyPort = 0
End Function

Sub OpenDashboard(p)
  sh.Run "http://127.0.0.1:" & p, 1, False
End Sub

port = FindHealthyPort()
If port > 0 Then
  OpenDashboard port
  WScript.Quit 0
End If

sh.Run "cmd /c npm run dev", 0, False

For i = 1 To READY_ATTEMPTS
  WScript.Sleep READY_SLEEP_MS
  port = FindHealthyPort()
  If port > 0 Then
    OpenDashboard port
    WScript.Quit 0
  End If
Next

MsgBox "ORACLE failed to start within 90 seconds.", vbExclamation, "ORACLE"
WScript.Quit 1
