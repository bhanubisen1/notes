# Builds Notes.exe with the C# compiler that ships with Windows, then lays the app out in -Out.
param([string]$Out = (Join-Path $env:USERPROFILE "Notes"))
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$fw = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
New-Item -ItemType Directory -Force $Out, "$Out\ui" | Out-Null
if (Test-Path "$Out\Notes.exe") { & "$Out\Notes.exe" --quit; Start-Sleep -Milliseconds 1200 } # close a running copy first
& "$fw\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /out:"$Out\Notes.exe" `
  /win32icon:"$here\src\notes.ico" /win32manifest:"$here\src\app.manifest" `
  /r:"$here\lib\Microsoft.Web.WebView2.Core.dll" /r:"$here\lib\Microsoft.Web.WebView2.WinForms.dll" `
  /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll `
  /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:Microsoft.CSharp.dll `
  "$here\src\Notes.cs"
if ($LASTEXITCODE -ne 0) { throw "Build failed" }
Copy-Item "$here\lib\*.dll" $Out -Force
Copy-Item "$here\ui\*" "$Out\ui" -Force
Copy-Item "$here\src\notes.ico" $Out -Force
"Built $Out\Notes.exe"
