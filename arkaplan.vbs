Set kabuk = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
klasor = fso.GetParentFolderName(WScript.ScriptFullName)
kabuk.CurrentDirectory = klasor
kabuk.Run "cmd /c """ & klasor & "\start.bat""", 0, False