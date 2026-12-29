$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
$root=(Resolve-Path "$PSScriptRoot/../..").Path
$dest=Join-Path $root 'MITQ-native.zip'
$temp=Join-Path $root "MITQ-native-$([guid]::NewGuid().ToString('N')).zip"
$targets=[ordered]@{
    'windows-amd64'='mitq-native.exe'
    'linux-amd64'='mitq-native-linux-amd64'
    'linux-arm64'='mitq-native-linux-arm64'
}
$zip=[IO.Compression.ZipFile]::Open($temp,'Create')
function Add-MITQFile($src,$path,[bool]$executable=$false) {
    $item=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $root $src),$path)
    if ($executable) { $item.ExternalAttributes=493 -shl 16 }
}
try {
    Add-MITQFile 'docs/native.md' 'README.md'
    foreach ($name in 'hello','greeting','scores','functions','order','contacts','dispatch') {
        Add-MITQFile "examples/$name.mtq" "examples/$name.mtq"
    }
    foreach ($target in $targets.Keys) {
        $file=$targets[$target]
        $exe=if ($target -eq 'windows-amd64') {'mitq.exe'} else {'mitq'}
        Add-MITQFile "dist/$file" "$target/$exe" $true
        Add-MITQFile "dist/$file.mtq" "$target/compiler.mtq"
    }
} finally { $zip.Dispose() }
[IO.File]::Move($temp,$dest,$true)
Write-Host $dest
