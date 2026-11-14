$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$Host.UI.RawUI.WindowTitle = 'Mo3amale - LIVE FAKE CASE'
$Host.UI.RawUI.BackgroundColor = 'Black'
$Host.UI.RawUI.ForegroundColor = 'White'
try {
  $Host.UI.RawUI.BufferSize = New-Object System.Management.Automation.Host.Size(120, 1000)
  $Host.UI.RawUI.WindowSize = New-Object System.Management.Automation.Host.Size(120, 46)
} catch { }
Clear-Host
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --conditions=react-server --env-file=.env.local scripts/demo-case.mts FAKE-0003
Write-Host ''
Write-Host 'Demo finished. This terminal stays open so you can inspect or record the result.' -ForegroundColor Cyan
