$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$distDir = Join-Path $root 'dist'
$stagingDir = Join-Path $distDir 'staging'
$zipPath = Join-Path $distDir 'bilingual-form-filler-v1.0.0.zip'

if (Test-Path $stagingDir) { Remove-Item -Recurse -Force $stagingDir }
if (Test-Path $zipPath) { Remove-Item -Force $zipPath }

New-Item -ItemType Directory -Force -Path $stagingDir | Out-Null

Copy-Item (Join-Path $root 'manifest.json') $stagingDir
Copy-Item -Recurse (Join-Path $root 'icons') (Join-Path $stagingDir 'icons')
Copy-Item -Recurse (Join-Path $root 'src') (Join-Path $stagingDir 'src')

Compress-Archive -Path (Join-Path $stagingDir '*') -DestinationPath $zipPath -Force
Remove-Item -Recurse -Force $stagingDir

Write-Host "Packaged deployment zip: $zipPath"
