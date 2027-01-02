param(
    [Parameter(Position = 0)]
    [string]$OutputDirectory,
    [string]$IsccPath = $env:ISCC
)

$ErrorActionPreference = 'Stop'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }

if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
    throw 'usage: packaging/windows/build.ps1 NEW_OUTPUT_DIRECTORY [-IsccPath ISCC.EXE]'
}

 $scriptDir = $PSScriptRoot
$root = (& git -C $scriptDir rev-parse --show-toplevel).Trim()
if ($LASTEXITCODE -ne 0 -or -not $root) { throw 'Run this script from a PostHub git checkout.' }
Set-Location -LiteralPath $root

$out = [IO.Path]::GetFullPath((Join-Path (Get-Location).Path $OutputDirectory))
if (Test-Path -LiteralPath $out) { throw 'Choose an unused output directory.' }

$version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "The Windows build expects a numeric package version, got '$version'." }
$releaseName = "PostHub-v$version-Windows-x64"
$nodeVersion = '24.24.0'
$nodeSha = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
$webView2Version = '1.0.4443.33'
$webView2Sha = 'a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b'

& git -C $root diff --quiet HEAD -- .
if ($LASTEXITCODE -ne 0) { throw 'Commit tracked changes before packaging.' }

$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
$npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $nodeCommand -or -not $npmCommand) { throw 'Node.js 24 and npm are required to build PostHub.' }
$localNodeVersion = (& $nodeCommand.Source --version).Trim()
$nodeMajor = [int]($localNodeVersion.TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 24) { throw "Node.js 24 or newer is required to build PostHub (found $localNodeVersion)." }

function Resolve-IsccPath {
    param([string]$Requested)
    if (-not [string]::IsNullOrWhiteSpace($Requested)) {
        if (-not (Test-Path -LiteralPath $Requested)) { throw "Inno Setup compiler not found: $Requested" }
        return (Resolve-Path -LiteralPath $Requested).Path
    }
    $command = Get-Command ISCC.exe -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    $candidates = @()
    if ($env:LOCALAPPDATA) {
        $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 7\ISCC.exe')
        $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe')
    }
    if ($env:ProgramFiles) {
        $candidates += (Join-Path $env:ProgramFiles 'Inno Setup 7\ISCC.exe')
        $candidates += (Join-Path $env:ProgramFiles 'Inno Setup 6\ISCC.exe')
    }
    $programFilesX86 = [Environment]::GetFolderPath('ProgramFilesX86')
    if ($programFilesX86) {
        $candidates += (Join-Path $programFilesX86 'Inno Setup 7\ISCC.exe')
        $candidates += (Join-Path $programFilesX86 'Inno Setup 6\ISCC.exe')
    }
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) { return $candidate }
    }
    throw 'Inno Setup 6.3+ or 7 (ISCC.exe) is required for the installer. Install it or pass -IsccPath.'
}

function Get-RemoteFile {
    param([string]$Uri, [string]$Destination)
    for ($attempt = 1; $attempt -le 3; $attempt++) {
        try {
            Invoke-WebRequest -Uri $Uri -OutFile $Destination -UseBasicParsing -TimeoutSec 300
            return
        } catch {
            if ($attempt -eq 3) { throw }
            Start-Sleep -Seconds 3
        }
    }
}

function Copy-RequiredFile {
    param([string]$Source, [string]$Destination, [string]$Label)
    if (-not (Test-Path -LiteralPath $Source)) { throw "Missing ${Label}: $Source" }
    Copy-Item -LiteralPath $Source -Destination $Destination -Force
}

$iscc = Resolve-IsccPath -Requested $IsccPath
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { throw '.NET Framework 4.x csc.exe was not found.' }
$icon = Join-Path $scriptDir 'PostHub.ico'
$manifest = Join-Path $scriptDir 'app.manifest'
if (-not (Test-Path -LiteralPath $icon)) { throw 'Missing packaging/windows/PostHub.ico. Run artwork.py first.' }

$work = Join-Path ([IO.Path]::GetTempPath()) ('PostHubWin.' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
New-Item -ItemType Directory -Path $work | Out-Null
try {
    $sourceZip = Join-Path $work 'source.zip'
    & git -C $root archive --format=zip -o $sourceZip HEAD
    if ($LASTEXITCODE -ne 0) { throw 'git archive failed.' }
    Expand-Archive -LiteralPath $sourceZip -DestinationPath (Join-Path $work 'source')

    $nodeZipName = "node-v$nodeVersion-win-x64.zip"
    $nodeZip = Join-Path $work $nodeZipName
    $cachedNode = $null
    if ($env:POSTHUB_NODE_CACHE) {
        $candidate = Join-Path $env:POSTHUB_NODE_CACHE $nodeZipName
        if (Test-Path -LiteralPath $candidate) { $cachedNode = $candidate }
    }
    if ($cachedNode) { Copy-Item -LiteralPath $cachedNode -Destination $nodeZip }
    else { Get-RemoteFile -Uri "https://nodejs.org/dist/v$nodeVersion/$nodeZipName" -Destination $nodeZip }
    $actualNodeSha = (Get-FileHash -LiteralPath $nodeZip -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualNodeSha -ne $nodeSha) { throw "Node.js archive checksum mismatch: $actualNodeSha" }
    Expand-Archive -LiteralPath $nodeZip -DestinationPath (Join-Path $work 'node')
    $nodeTree = Join-Path $work "node\node-v$nodeVersion-win-x64"

    $sourceDir = Join-Path $work 'source'
    Push-Location -LiteralPath $sourceDir
    try {
        & $npmCommand.Source ci --ignore-scripts --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
        & $npmCommand.Source run build
        if ($LASTEXITCODE -ne 0) { throw 'npm run build failed.' }
        & $npmCommand.Source run stage -- (Join-Path $work 'runtime')
        if ($LASTEXITCODE -ne 0) { throw 'npm run stage failed.' }
    } finally {
        Pop-Location
    }

    $webView2Dir = Join-Path $work 'webview2'
    $webView2Package = Join-Path $work "microsoft.web.webview2.$webView2Version.nupkg"
    $cachedWebView2 = Join-Path $root "packaging\windows\.cache\microsoft.web.webview2.$webView2Version.nupkg"
    if (Test-Path -LiteralPath $cachedWebView2) {
        Copy-Item -LiteralPath $cachedWebView2 -Destination $webView2Package
    } else {
        Get-RemoteFile -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$webView2Version/microsoft.web.webview2.$webView2Version.nupkg" -Destination $webView2Package
    }
    $actualWebView2Sha = (Get-FileHash -LiteralPath $webView2Package -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualWebView2Sha -ne $webView2Sha) { throw "WebView2 SDK checksum mismatch: $actualWebView2Sha" }
    $webView2Zip = Join-Path $work 'webview2.zip'
    Copy-Item -LiteralPath $webView2Package -Destination $webView2Zip
    Expand-Archive -LiteralPath $webView2Zip -DestinationPath $webView2Dir

    $app = Join-Path $work $releaseName
    New-Item -ItemType Directory -Path $app | Out-Null
    Copy-Item -LiteralPath (Join-Path $work 'runtime') -Destination (Join-Path $app 'runtime') -Recurse
    $runtimeDir = Join-Path $app 'runtime'
    $macLauncher = Join-Path $runtimeDir 'PostHub.command'
    if (Test-Path -LiteralPath $macLauncher) { Remove-Item -LiteralPath $macLauncher -Force }
    foreach ($entry in @('typescript', '@typescript', '.bin')) {
        $candidate = Join-Path $runtimeDir ('node_modules\' + $entry)
        if (Test-Path -LiteralPath $candidate) { Remove-Item -LiteralPath $candidate -Recurse -Force }
    }
    Get-ChildItem -LiteralPath $app -Recurse -Force -File | Where-Object { $_.Extension -eq '.map' -or $_.Name -eq '.DS_Store' } | Remove-Item -Force

    $forbidden = Get-ChildItem -LiteralPath $app -Recurse -Force -File | Where-Object {
        $_.Name -eq '.env' -or $_.Name -like '*.node' -or $_.Name -like '*.sqlite*' -or
        $_.Name -eq 'channels.json' -or $_.Name -eq 'browser-accounts.json' -or $_.Name -eq 'bluesky-oauth.json' -or
        $_.Name -eq 'video-plan.json' -or $_.Name -like '*.key' -or $_.Name -like '*.pem'
    }
    if ($forbidden) { throw "Unexpected data or native dependency in application: $($forbidden[0].FullName)" }

    $licenseDir = Join-Path $app 'licenses'
    New-Item -ItemType Directory -Path $licenseDir | Out-Null
    Copy-RequiredFile -Source (Join-Path $nodeTree 'LICENSE') -Destination (Join-Path $licenseDir 'LICENSE-node.txt') -Label 'Node.js license'
    Copy-RequiredFile -Source (Join-Path $runtimeDir 'LICENSE-liquid-glass.txt') -Destination (Join-Path $licenseDir 'LICENSE-liquid-glass.txt') -Label 'liquid-glass license'
    Copy-RequiredFile -Source (Join-Path $webView2Dir 'LICENSE.txt') -Destination (Join-Path $licenseDir 'LICENSE-WebView2.txt') -Label 'WebView2 license'
    $sourceNodeModules = Join-Path $sourceDir 'node_modules'
    $licenses = @(
        @('@fontsource-variable\manrope\LICENSE', 'LICENSE-Manrope.txt'),
        @('react\LICENSE', 'LICENSE-React.txt'),
        @('react-dom\LICENSE', 'LICENSE-ReactDOM.txt'),
        @('lucide-react\LICENSE', 'LICENSE-Lucide.txt'),
        @('@icons-pack\react-simple-icons\LICENSE', 'LICENSE-SimpleIcons.txt'),
        @('scheduler\LICENSE', 'LICENSE-Scheduler.txt')
    )
    foreach ($entry in $licenses) {
        Copy-RequiredFile -Source (Join-Path $sourceNodeModules $entry[0]) -Destination (Join-Path $licenseDir $entry[1]) -Label $entry[1]
    }
    Copy-RequiredFile -Source (Join-Path $sourceDir 'README.md') -Destination (Join-Path $app 'README.md') -Label 'README.md'

    Copy-RequiredFile -Source (Join-Path $nodeTree 'node.exe') -Destination (Join-Path $runtimeDir 'node.exe') -Label 'node.exe'
    Copy-RequiredFile -Source (Join-Path $webView2Dir 'lib\net462\Microsoft.Web.WebView2.Core.dll') -Destination (Join-Path $app 'Microsoft.Web.WebView2.Core.dll') -Label 'WebView2 Core DLL'
    Copy-RequiredFile -Source (Join-Path $webView2Dir 'lib\net462\Microsoft.Web.WebView2.WinForms.dll') -Destination (Join-Path $app 'Microsoft.Web.WebView2.WinForms.dll') -Label 'WebView2 WinForms DLL'
    Copy-RequiredFile -Source (Join-Path $webView2Dir 'runtimes\win-x64\native\WebView2Loader.dll') -Destination (Join-Path $app 'WebView2Loader.dll') -Label 'WebView2Loader DLL'
    Copy-RequiredFile -Source (Join-Path $scriptDir 'app.config') -Destination (Join-Path $app 'PostHub.exe.config') -Label 'PostHub.exe.config'

    $assemblyVersion = "$version.0"
    $buildInfo = @"
namespace PostHubWindows
{
    internal static class BuildInfo
    {
        public const string Version = "$version";
    }
}
"@
    $assemblyInfo = @"
using System.Reflection;
using System.Runtime.InteropServices;

[assembly: AssemblyTitle("PostHub")]
[assembly: AssemblyDescription("PostHub local-first social publishing studio")]
[assembly: AssemblyCompany("PostHub")]
[assembly: AssemblyProduct("PostHub")]
[assembly: AssemblyVersion("$assemblyVersion")]
[assembly: AssemblyFileVersion("$assemblyVersion")]
[assembly: AssemblyInformationalVersion("$version")]
[assembly: ComVisible(false)]
"@
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [IO.File]::WriteAllText((Join-Path $work 'BuildInfo.cs'), $buildInfo, $utf8)
    [IO.File]::WriteAllText((Join-Path $work 'AssemblyInfo.cs'), $assemblyInfo, $utf8)

    $cscArgs = @(
        '/nologo', '/target:winexe', '/platform:x64', '/optimize+',
        ('/out:' + (Join-Path $app 'PostHub.exe')),
        ('/win32icon:' + $icon),
        ('/win32manifest:' + $manifest),
        ('/resource:' + $icon + ',PostHub.ico'),
        '/r:System.dll', '/r:System.Core.dll', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:System.Web.Extensions.dll',
        ('/r:' + (Join-Path $webView2Dir 'lib\net462\Microsoft.Web.WebView2.Core.dll')),
        ('/r:' + (Join-Path $webView2Dir 'lib\net462\Microsoft.Web.WebView2.WinForms.dll')),
        (Join-Path $scriptDir 'PostHub.cs'),
        (Join-Path $work 'BuildInfo.cs'),
        (Join-Path $work 'AssemblyInfo.cs')
    )
    & $csc @cscArgs
    if ($LASTEXITCODE -ne 0) { throw 'csc failed.' }

    New-Item -ItemType Directory -Path $out | Out-Null
    $iss = Join-Path $scriptDir 'PostHub.iss'
    & $iscc ("/DAppVersion=$version") ("/DSourceDir=$app") ("/DOutputDir=$out") $iss
    if ($LASTEXITCODE -ne 0) { throw 'Inno Setup compilation failed.' }

    $zipPath = Join-Path $out ($releaseName + '.zip')
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    Add-Type -AssemblyName System.IO.Compression
    $rawZipPath = Join-Path $work 'app-raw.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($app, $rawZipPath, [IO.Compression.CompressionLevel]::Optimal, $true)
    # Windows PowerShell 5.1 writes backslashes in ZIP entry names. Rewrite them with forward slashes
    # so the portable archive follows the ZIP specification and extracts correctly outside Windows too.
    $rawZip = [IO.Compression.ZipFile]::OpenRead($rawZipPath)
    try {
        $normalizedZip = [IO.Compression.ZipFile]::Open($zipPath, [IO.Compression.ZipArchiveMode]::Create)
        try {
            foreach ($entry in $rawZip.Entries) {
                $entryName = $entry.FullName.Replace('\', '/')
                $targetEntry = $normalizedZip.CreateEntry($entryName, [IO.Compression.CompressionLevel]::Optimal)
                if ($entry.Length -gt 0) {
                    $input = $entry.Open()
                    try {
                        $output = $targetEntry.Open()
                        try { $input.CopyTo($output) } finally { $output.Dispose() }
                    } finally { $input.Dispose() }
                }
            }
        } finally { $normalizedZip.Dispose() }
    } finally { $rawZip.Dispose() }

    $setupPath = Join-Path $out ($releaseName + '-Setup.exe')
    if (-not (Test-Path -LiteralPath $setupPath)) { throw "Expected installer was not produced: $setupPath" }
    $sums = foreach ($artifact in @(($releaseName + '-Setup.exe'), ($releaseName + '.zip'))) {
        $filePath = Join-Path $out $artifact
        $hash = (Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $artifact"
    }
    [IO.File]::WriteAllText((Join-Path $out 'SHA256SUMS.txt'), (($sums -join "`n") + "`n"), $utf8)

    & (Join-Path $scriptDir 'verify.ps1') $out
    Write-Host "Built $setupPath"
    Write-Host "Built $zipPath"
} finally {
    if (Test-Path -LiteralPath $work) {
        Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    }
}
