Option Explicit
Dim fso, shell, scriptDir, launcherPath, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
launcherPath = fso.BuildPath(scriptDir, "desktop-launcher.mjs")
cmd = "node """ & launcherPath & """"
' 0 = hide console window completely, False = do not wait
shell.Run cmd, 0, False
