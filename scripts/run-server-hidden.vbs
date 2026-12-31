Option Explicit
Dim fso, shell, scriptDir, projectDir, runnerPath, nodeExe, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
projectDir = fso.GetParentFolderName(scriptDir)
runnerPath = fso.BuildPath(scriptDir, "run-server.mjs")
shell.CurrentDirectory = projectDir

nodeExe = "node"
If fso.FileExists("C:\Program Files\nodejs\node.exe") Then
  nodeExe = """C:\Program Files\nodejs\node.exe"""
End If

cmd = nodeExe & " """ & runnerPath & """"
' 0 = completely hidden (no Node.js console window), False = return immediately
shell.Run cmd, 0, False
