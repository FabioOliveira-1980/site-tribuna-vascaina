' Roda o robo.js sem abrir janela preta. Usado pelo Agendador de Tarefas do Windows.
Set shell = CreateObject("WScript.Shell")
pasta = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = pasta
WScript.Quit shell.Run("""C:\Program Files\nodejs\node.exe"" """ & pasta & "\robo.js""", 0, True)
