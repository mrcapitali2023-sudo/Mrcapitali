# start-public.ps1 - start a public tunnel (run with VPN on)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$cf = Join-Path $root 'cloudflared.exe'
if (-not (Test-Path $cf)) {
    Write-Host 'Downloading cloudflared ...'
    Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile $cf
}
Get-Process -Name cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 1

$log = Join-Path $env:TEMP 'mrcapitali-tunnel.log'
if (Test-Path $log) { Remove-Item $log -Force }
$proc = Start-Process -FilePath $cf -ArgumentList 'tunnel','--url','http://localhost:3000' -RedirectStandardOutput $log -RedirectStandardError $log -PassThru -WindowStyle Hidden

Write-Host 'Waiting for public URL ...'
$url = $null
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 1
    if (Test-Path $log) {
        $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1
        if ($m) { $url = $m.Matches[0].Value; break }
    }
}
if (-not $url) {
    Write-Host 'Failed to create tunnel. Try again with VPN on.' -ForegroundColor Red
    exit 1
}
Write-Host "Public URL: $url" -ForegroundColor Green

$bun = if (Test-Path "$env:FREEBUFF_BUN") { $env:FREEBUFF_BUN } else { 'bun' }
$code = "import{setSetting}from'./src/db.js'; await setSetting('public_base_url','$url');"
Set-Content -Path (Join-Path $root '_apply_url.mjs') -Value $code
& $bun (Join-Path $root '_apply_url.mjs')
Remove-Item (Join-Path $root '_apply_url.mjs') -ErrorAction SilentlyContinue

Write-Host ''
Write-Host "Admin panel: $url/admin"
Write-Host "Investor form: $url/financial-psychology-test/fc9091c496b65931b4f0992b6277ae0a"
Write-Host ''
Write-Host 'Tunnel keeps running in background. Run stop-public.ps1 to stop it.'