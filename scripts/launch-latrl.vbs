Option Explicit
Dim fso, shell, scriptDir, projectDir, launcherPath, nodeExe, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
projectDir = fso.GetParentFolderName(scriptDir)
launcherPath = fso.BuildPath(scriptDir, "desktop-launcher.mjs")
shell.CurrentDirectory = projectDir

nodeExe = "node"
If fso.FileExists("C:\Program Files\nodejs\node.exe") Then
  nodeExe = """C:\Program Files\nodejs\node.exe"""
End If

cmd = nodeExe & " """ & launcherPath & """"
' 0 = hide console window completely, False = do not wait
shell.Run cmd, 0, False
