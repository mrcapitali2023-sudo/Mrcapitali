# stop-public.ps1 - stop the public tunnel
Get-Process -Name cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$bun = if (Test-Path "$env:FREEBUFF_BUN") { $env:FREEBUFF_BUN } else { 'bun' }
$code = "import{deleteSetting}from'./src/db.js'; await deleteSetting('public_base_url');"
Set-Content -Path (Join-Path $root '_apply_url.mjs') -Value $code
& $bun (Join-Path $root '_apply_url.mjs')
Remove-Item (Join-Path $root '_apply_url.mjs') -ErrorAction SilentlyContinue
Write-Host 'Tunnel stopped. Links reverted to LAN (Wi-Fi) mode.'