# Compile both distribution formats from the same payload. On Linux, ISCC_EXE
# is the path to Inno Setup's compiler in a Wine prefix.
#Requires -Version 7.0
param([switch]$Sign, [string]$Compiler = $env:ISCC_EXE)
$ErrorActionPreference = 'Stop'
$config = Get-Content -Raw "$PSScriptRoot/../../nsh.json" | ConvertFrom-Json
$build = (Resolve-Path "$PSScriptRoot/../../target/windows").Path
$stem = "renCal-$($config.version)-windows-x86_64"
$work = New-Item -ItemType Directory -Path "$build/setup-$([guid]::NewGuid())"
Push-Location $work.FullName
try {
    [IO.Compression.ZipFile]::ExtractToDirectory("$build/$stem.zip", $work.FullName)
    $app = Get-Content -Raw ./renCal/nsh/app.json | ConvertFrom-Json
    if ($app.id -ne $config.id -or $app.version -ne $config.version) {
        throw 'The Windows ZIP does not match app/nsh.json.'
    }
    Copy-Item "$PSScriptRoot/installer.iss" .
    $options = @('/Qp', "/DAppVersion=$($config.version)", "/DAppId=$($config.id)")
    if ($Sign) {
        if (!$IsWindows) { throw 'Production signing requires a Windows runner.' }
        $options += & "$PSScriptRoot/sign.ps1" -Directory $work.FullName
    }

    if ($IsWindows) {
        if (!$Compiler) { $Compiler = 'ISCC.exe' }
        & $Compiler @options installer.iss
    } else {
        if (!$Compiler) { throw 'Set ISCC_EXE to the path to ISCC.exe in your Wine prefix.' }
        & wine $Compiler @options installer.iss
    }
    if ($LASTEXITCODE -ne 0) { throw "Inno Setup failed ($LASTEXITCODE)." }
    $setup = Get-Item "./$stem-setup.exe"
    if ($Sign) {
        if ((Get-AuthenticodeSignature $setup.FullName).Status -ne 'Valid') {
            throw 'Invalid installer signature.'
        }
        [IO.Compression.ZipFile]::CreateFromDirectory(
            "$($work.FullName)/renCal", "$($work.FullName)/$stem.zip",
            [IO.Compression.CompressionLevel]::Optimal, $true)
    } else {
        Copy-Item "$build/$stem.zip" .
    }
    New-Item -ItemType Directory -Force "$build/bundle/windows", "$build/bundle/update" | Out-Null
    Move-Item -Force $setup.FullName "$build/bundle/windows/$stem-setup.exe"
    Move-Item -Force "./$stem.zip" "$build/bundle/update/$stem.zip"
    Write-Host "Windows installer: $build/bundle/windows/$stem-setup.exe"
} finally {
    Pop-Location
    Remove-Item -Recurse -Force -LiteralPath $work.FullName
}
