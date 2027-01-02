# Run on a disposable Windows runner without a previous renCal install.
param([switch]$Signed)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$bundle = "$PSScriptRoot/../../target/windows/bundle"
$config = Get-Content -Raw "$PSScriptRoot/../../nsh.json" | ConvertFrom-Json
$stem = "renCal-$($config.version)-windows-x86_64"
$setup = (Get-Item "$bundle/windows/$stem-setup.exe").FullName
$app = "$env:LOCALAPPDATA\Programs\renCal"
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'renCal.lnk'
$entry = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$($config.id)_is1"
if ((Test-Path $app) -or (Test-Path $entry) -or (Test-Path $shortcut) -or (Get-Process renCal -ErrorAction SilentlyContinue)) {
    throw 'The installer test needs a clean Windows profile.'
}

function Invoke-Setup([string]$Path) {
    $process = Start-Process -FilePath $Path -ArgumentList '/VERYSILENT /NORESTART /SUPPRESSMSGBOXES /SP-' -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "$Path exited with $($process.ExitCode)." }
}

$temp = New-Item -ItemType Directory -Path "$env:TEMP/renCal-$([guid]::NewGuid())"
try {
    [IO.Compression.ZipFile]::ExtractToDirectory("$bundle/update/$stem.zip", $temp.FullName)
    Invoke-Setup $setup
    $registration = Get-ItemProperty $entry
    if ($registration.DisplayVersion -ne $config.version -or $registration.InstallLocation.TrimEnd('\') -ne $app) {
        throw 'Incorrect version or location in Installed apps.'
    }
    if (!(Test-Path $shortcut)) { throw 'Missing Start menu shortcut.' }

    # Reinstall over an older layout. Obsolete bundled files must disappear.
    Set-Content "$app/nsh/obsolete.txt" 'old asset'
    Invoke-Setup $setup
    if (Test-Path "$app/nsh/obsolete.txt") { throw 'Upgrade left stale assets.' }
    $source = Join-Path $temp.FullName 'renCal'
    foreach ($file in Get-ChildItem $source -Recurse -File) {
        $installed = Join-Path $app $file.FullName.Substring($source.Length + 1)
        if ((Get-FileHash $file.FullName).Hash -ne (Get-FileHash $installed).Hash) {
            throw "Installer and ZIP differ at $installed."
        }
    }
    $uninstaller = $registration.UninstallString.Trim('"')
    if ($Signed) {
        foreach ($file in @($setup) + (Get-ChildItem $app -Recurse -Filter '*.exe').FullName) {
            $signature = Get-AuthenticodeSignature $file
            if ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate) {
                throw "Missing valid timestamped signature on $file."
            }
        }
    }
    Invoke-Setup $uninstaller
    if ((Test-Path $entry) -or (Test-Path $shortcut) -or (Test-Path "$app/renCal.exe") -or (Test-Path "$app/providers") -or (Test-Path "$app/nsh")) {
        throw 'Uninstall left application files or registration behind.'
    }
    Write-Host 'Verified install, upgrade, ZIP contents and uninstall.'
} finally {
    Remove-Item -Recurse -Force -LiteralPath $temp.FullName
}
