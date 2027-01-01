# Run after Azure login on the Windows release runner. The credentials stay
# with Azure CLI. Only the public signing profile goes into the metadata.
param([Parameter(Mandatory)][string]$Directory)
$ErrorActionPreference = 'Stop'
$profileInfo = @{
    Endpoint = $env:WINDOWS_SIGNING_ENDPOINT
    CodeSigningAccountName = $env:WINDOWS_SIGNING_ACCOUNT
    CertificateProfileName = $env:WINDOWS_SIGNING_PROFILE
}
foreach ($field in $profileInfo.Keys) {
    if (!$profileInfo[$field]) { throw "Missing Artifact Signing field $field." }
}
$profileInfo | ConvertTo-Json | Set-Content "$Directory/metadata.json" -Encoding utf8NoBOM

$kit = "${env:ProgramFiles(x86)}\Windows Kits\10\bin"
$tool = Get-ChildItem "$kit\10.*\x64\signtool.exe" |
    Sort-Object { [version]$_.Directory.Parent.Name } -Descending |
    Select-Object -First 1
if (!$tool) { throw 'SignTool was not found in the Windows SDK.' }
$client = 'https://api.nuget.org/v3-flatcontainer/microsoft.artifactsigning.client/1.0.151/microsoft.artifactsigning.client.1.0.151.nupkg'
Invoke-WebRequest $client -OutFile "$Directory/client.zip"
if ((Get-FileHash "$Directory/client.zip").Hash -ne '35375a4bc4e1102da729fc3d8d9925f774c3baae6b8b7ff6398d948ca9ab0d8a') {
    throw 'Artifact Signing client checksum mismatch.'
}
Expand-Archive "$Directory/client.zip" "$Directory/client"
$signArgs = @('sign', '/fd', 'SHA256', '/tr', 'http://timestamp.acs.microsoft.com', '/td', 'SHA256',
    '/dlib', "$Directory\client\bin\x64\Azure.CodeSigning.Dlib.dll", '/dmdf', "$Directory\metadata.json")

# Sign the app and its bundled providers before either archive is made.
$files = (Get-ChildItem "$Directory/renCal" -Recurse -File -Filter '*.exe').FullName
& $tool.FullName @signArgs @files | Out-Host
if ($LASTEXITCODE -ne 0) { throw 'Could not sign Windows executables.' }
& $tool.FullName verify /pa /tw @files | Out-Host
if ($LASTEXITCODE -ne 0) { throw 'Windows signature verification failed.' }

# Inno substitutes $q for a quote and $f for the quoted file to sign.
$command = (@($tool.FullName) + $signArgs | ForEach-Object { '$q' + $_ + '$q' }) -join ' '
'/DSignRelease'
'/Sauthenticode=' + $command + ' $f'
