param(
    [Parameter(Position = 0)]
    [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
    throw 'usage: packaging/windows/verify.ps1 OUTPUT_DIRECTORY'
}
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = (& git -C $scriptDir rev-parse --show-toplevel).Trim()
if ($LASTEXITCODE -ne 0 -or -not $root) { throw 'Run this script from a PostHub git checkout.' }
$version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$releaseName = "PostHub-v$version-Windows-x64"
$setupName = "$releaseName-Setup.exe"
$zipName = "$releaseName.zip"
$out = (Resolve-Path -LiteralPath $OutputDirectory).Path
$setupPath = Join-Path $out $setupName
$zipPath = Join-Path $out $zipName
$sumsPath = Join-Path $out 'SHA256SUMS.txt'

foreach ($required in @($setupPath, $zipPath, $sumsPath)) {
    if (-not (Test-Path -LiteralPath $required)) { throw "Missing release artifact: $required" }
}

$expectedHashes = @{}
foreach ($line in (Get-Content -LiteralPath $sumsPath)) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    if ($line -notmatch '^([0-9a-f]{64})  ([A-Za-z0-9._-]+)$') { throw "Malformed SHA256SUMS line: $line" }
    $hash = $Matches[1]
    $artifactName = $Matches[2]
    if ($artifactName -ne $setupName -and $artifactName -ne $zipName) { throw "Unexpected artifact in SHA256SUMS.txt: $artifactName" }
    if ($expectedHashes.ContainsKey($artifactName)) { throw "Duplicate checksum entry: $artifactName" }
    $expectedHashes[$artifactName] = $hash
    $artifactPath = Join-Path $out $artifactName
    if (-not (Test-Path -LiteralPath $artifactPath)) { throw "Checksummed file is missing: $artifactName" }
    $actualHash = (Get-FileHash -LiteralPath $artifactPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $hash) { throw "SHA-256 mismatch for $artifactName`n  expected $hash`n  actual   $actualHash" }
}
foreach ($expectedName in @($setupName, $zipName)) {
    if (-not $expectedHashes.ContainsKey($expectedName)) { throw "SHA256SUMS.txt is missing $expectedName" }
}

$setupInfo = (Get-Item -LiteralPath $setupPath).VersionInfo
if ($setupInfo.ProductVersion -notlike "$version*") { throw "Installer ProductVersion is '$($setupInfo.ProductVersion)', expected '$version'." }
if ($setupInfo.FileVersion -notlike "$version*") { throw "Installer FileVersion is '$($setupInfo.FileVersion)', expected '$version'." }

$work = Join-Path ([IO.Path]::GetTempPath()) ('PostHubVerify.' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
New-Item -ItemType Directory -Path $work | Out-Null
try {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::OpenRead($zipPath)
    try {
        $badEntry = $archive.Entries | Where-Object { $_.FullName.Contains('\') } | Select-Object -First 1
        if ($badEntry) { throw "Archive entry uses backslashes instead of forward slashes: $($badEntry.FullName)" }
    } finally {
        $archive.Dispose()
    }
    [IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $work)
    $app = Join-Path $work $releaseName
    if (-not (Test-Path -LiteralPath $app)) { throw "Archive does not contain the expected top-level folder: $releaseName" }
    $runtimeDir = Join-Path $app 'runtime'

    $expectedFiles = @(
        'PostHub.exe', 'PostHub.exe.config', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll',
        'WebView2Loader.dll', 'README.md',
        'licenses\LICENSE-node.txt', 'licenses\LICENSE-liquid-glass.txt', 'licenses\LICENSE-WebView2.txt',
        'licenses\LICENSE-Manrope.txt', 'licenses\LICENSE-React.txt', 'licenses\LICENSE-ReactDOM.txt',
        'licenses\LICENSE-Lucide.txt', 'licenses\LICENSE-SimpleIcons.txt', 'licenses\LICENSE-Scheduler.txt',
        'runtime\node.exe', 'runtime\server\index.mjs', 'runtime\mcp\index.mjs',
        'runtime\shared\count.mjs', 'runtime\shared\stats.mjs',
        'runtime\dist\index.html', 'runtime\package.json', 'runtime\package-lock.json', 'runtime\node_modules'
    )
    foreach ($relative in $expectedFiles) {
        $full = Join-Path $app $relative
        if (-not (Test-Path -LiteralPath $full)) { throw "Payload is missing $relative" }
    }
    if (Test-Path -LiteralPath (Join-Path $runtimeDir 'PostHub.command')) { throw 'macOS launcher leaked into the Windows payload.' }
    foreach ($excluded in @('typescript', '@typescript', '.bin')) {
        if (Test-Path -LiteralPath (Join-Path $runtimeDir ('node_modules\' + $excluded))) { throw "Build-only runtime dependency leaked into the payload: $excluded" }
    }
    if (Get-ChildItem -LiteralPath $app -Recurse -Force -File -Filter '*.map' | Select-Object -First 1) { throw 'Source map leaked into the payload.' }
    $forbidden = Get-ChildItem -LiteralPath $app -Recurse -Force -File | Where-Object {
        $_.Name -eq '.env' -or $_.Name -like '*.node' -or $_.Name -like '*.sqlite*' -or
        $_.Name -eq 'channels.json' -or $_.Name -eq 'browser-accounts.json' -or $_.Name -eq 'bluesky-oauth.json' -or
        $_.Name -eq 'video-plan.json' -or $_.Name -like '*.key' -or $_.Name -like '*.pem'
    }
    if ($forbidden) { throw "Payload contains a forbidden data or native file: $($forbidden[0].FullName)" }

    $exeInfo = (Get-Item -LiteralPath (Join-Path $app 'PostHub.exe')).VersionInfo
    if ($exeInfo.ProductVersion -notlike "$version*") { throw "PostHub.exe ProductVersion is '$($exeInfo.ProductVersion)', expected '$version'." }
    if ($exeInfo.FileVersion -ne "$version.0") { throw "PostHub.exe FileVersion is '$($exeInfo.FileVersion)', expected '$version.0'." }
    $runtimePackage = Get-Content -LiteralPath (Join-Path $runtimeDir 'package.json') -Raw | ConvertFrom-Json
    if ($runtimePackage.version -ne $version) { throw "Runtime package.json version is '$($runtimePackage.version)', expected '$version'." }
    $nodeVersion = (& (Join-Path $runtimeDir 'node.exe') --version).Trim()
    if ($LASTEXITCODE -ne 0 -or $nodeVersion -ne 'v24.24.0') { throw "Bundled node.exe reported '$nodeVersion', expected v24.24.0." }

    Write-Host "Verified $setupName, $zipName and SHA256SUMS.txt for PostHub $version."
} finally {
    if (Test-Path -LiteralPath $work) {
        Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    }
}
