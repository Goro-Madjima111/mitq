# Run after build.ps1 -All. Use the current host compiler to create each
# cross-compiler from the corresponding target source in dist.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
$root = (Resolve-Path "$PSScriptRoot/../..").Path
$previousHome = $env:MITQ_HOME
$working = Join-Path $root ".tools/native/$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Path $working -Force | Out-Null
$targets = [ordered]@{
    'windows-amd64' = 'mitq-native.exe'
    'linux-amd64' = 'mitq-native-linux-amd64'
    'linux-arm64' = 'mitq-native-linux-arm64'
    'darwin-amd64' = 'mitq-native-darwin-amd64'
    'darwin-arm64' = 'mitq-native-darwin-arm64'
}
$suffix = ''
if ($env:OS -eq 'Windows_NT') {
    $compiler = "$root/dist/mitq.exe"
    $suffix = '.exe'
} else {
    $osName = if ($IsMacOS) { 'darwin' } else { 'linux' }
    $cpu = if ([Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString() -eq 'Arm64') { 'arm64' } else { 'amd64' }
    $compiler = "$root/dist/mitq-$osName-$cpu"
}
$archive = Join-Path $working 'MITQ-Backend.zip'
$zip = [IO.Compression.ZipFile]::Open($archive,'Create')
try {
    $env:MITQ_HOME = Join-Path $working 'packages'
    & $compiler install http
    if ($LASTEXITCODE) { throw 'Cannot install http in the isolated build directory' }
    & $compiler install auth
    if ($LASTEXITCODE) { throw 'Cannot install auth in the isolated build directory' }
    & $compiler install db
    if ($LASTEXITCODE) { throw 'Cannot install db in the isolated build directory' }
    foreach ($name in 'main.mtq','README.md','README.ru.md','SERVER.md','SERVER.ru.md','Caddyfile','Caddyfile.local','api.caddy','mitq-backend.service') {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,"$root/examples/backend/$name",$name)
    }
    foreach ($target in $targets.Keys) {
        $cross = "$working/compile-$target$suffix"
        $output = "$working/tasks-$target$suffix"
        & $compiler build "$root/dist/$($targets[$target]).mtq" -o $cross
        if ($LASTEXITCODE) { throw "Cannot build compiler for $target" }
        & $cross build "$root/examples/backend/main.mtq" -o $output
        if ($LASTEXITCODE) { throw "Cannot build backend for $target" }
        $name = if ($target -eq 'windows-amd64') { 'MITQ-Backend.exe' } else { 'MITQ-Backend' }
        $entry = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$output,"$target/$name")
        if ($target -ne 'windows-amd64') { $entry.ExternalAttributes = 493 -shl 16 }
    }
} finally {
    $zip.Dispose()
    $env:MITQ_HOME = $previousHome
}
Copy-Item -LiteralPath "$working/tasks-windows-amd64$suffix" -Destination "$root/MITQ-Backend.exe" -Force
Copy-Item -LiteralPath $archive -Destination "$root/MITQ-Backend.zip" -Force
Write-Host "Backend images in $working"
