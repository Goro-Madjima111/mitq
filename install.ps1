$ErrorActionPreference = "Stop"
$exe = (Resolve-Path (Join-Path $PSScriptRoot 'dist\mitq.exe')).Path
$bin = Join-Path $env:USERPROFILE '.local\bin'
if (($env:Path -split ';').TrimEnd('\') -notcontains $bin) {
    throw "Add $bin to your user PATH first."
}
New-Item -Path $bin -ItemType Directory -Force | Out-Null
$launcher = Join-Path $bin 'mitq.cmd'
$command = '@"' + $exe + '" %*'
if (Test-Path $launcher) {
    if ((Get-Content $launcher -Raw).TrimEnd() -ne $command) { throw "Already exists: $launcher" }
} else {
    if (Get-Command mitq -ErrorAction SilentlyContinue) { throw 'Another mitq command already exists.' }
     $command | Out-File -LiteralPath $launcher -Encoding ascii -NoClobber
}
Get-Command mitq | Select-Object Source

