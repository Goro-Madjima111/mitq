# Build MITQ Desk as a Windows GUI application without changing the compiler defaults.
param([string] $OutputPath = 'MITQ-Desk.exe')
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'On Linux and macOS use mitq build main.mtq -o MITQ-Desk' }
if ([IO.Path]::GetExtension($OutputPath) -ine '.exe') { throw 'Expected an .exe output path' }
if (Test-Path -LiteralPath $OutputPath) { throw "File already exists: $OutputPath" }
mitq build "$PSScriptRoot\main.mtq" -o $OutputPath
if ($LASTEXITCODE -ne 0) { throw 'MITQ build failed' }

# The Subsystem field is 68 bytes into the PE32+ optional header.
$file = [IO.File]::Open((Resolve-Path -LiteralPath $OutputPath).Path, 'Open', 'ReadWrite', 'None')
try {
    $reader = [IO.BinaryReader]::new($file)
    $file.Position = 0x3c
    $pe = $reader.ReadUInt32()
    $file.Position = $pe
    if ($reader.ReadUInt32() -ne 0x4550) { throw 'Invalid PE signature' }
    $file.Position = $pe + 24
    if ($reader.ReadUInt16() -ne 0x20b) { throw 'Expected a PE32+ application' }
    $file.Position = $pe + 24 + 68
    if ($reader.ReadUInt16() -eq 3) {
        $file.Position -= 2
        $file.WriteByte(2)
    }
} finally {
    $file.Dispose()
}
