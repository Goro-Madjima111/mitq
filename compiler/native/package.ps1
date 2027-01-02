$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
$root=(Resolve-Path "$PSScriptRoot/../..").Path
$dest=Join-Path $root 'MITQ-native.zip'
$temp=Join-Path $root "MITQ-native-$([guid]::NewGuid().ToString('N')).zip"
$targets=[ordered]@{
    'windows-amd64'='mitq-native.exe'
    'linux-amd64'='mitq-native-linux-amd64'
    'darwin-arm64'='mitq-native-darwin-arm64'
    'darwin-amd64'='mitq-native-darwin-amd64'
    'linux-arm64'='mitq-native-linux-arm64'
}
$zip=[IO.Compression.ZipFile]::Open($temp,'Create')
function Add-MITQFile($src,$path,[bool]$executable=$false) {
    $item=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $root $src),$path)
    if ($executable) { $item.ExternalAttributes=493 -shl 16 }
}
try {
    Add-MITQFile 'docs/native.md' 'README.md'
    Add-MITQFile 'docs/native.en.md' 'README.en.md'
    Add-MITQFile 'main.mtq' 'main.mtq'
    foreach ($topic in 'guide','packages','bridge','build','selfhost','native') {
        foreach ($lang in '', '.en') {
            $doc="docs/$topic$lang.md"
            Add-MITQFile $doc $doc
        }
    }
    foreach ($name in 'hello','greeting','scores','functions','defaults','anonymous','closures','annotations','records','variants','strict','loops','operators','dictionaries','types','sequences','order','contacts','dispatch') {
        Add-MITQFile "examples/$name.mtq" "examples/$name.mtq"
    }
    foreach ($name in 'WebView2Loader.dll','WebView2-LICENSE.txt','WebView2-NOTICE.txt') {
        Add-MITQFile "dist/$name" "windows-amd64/$name"
    }
    foreach ($folder in 'desktop','desk','backend','estimate','packages','database') {
        foreach ($file in (Get-ChildItem -LiteralPath "$root/examples/$folder" -File)) {
            if ($file.Name -in "mitq-data.json","mitq-data.json.tmp") { continue }
            if ($file.Name -match '\.(sqlite3?|db)(-.*)?$') { continue }
            if ($file.Name -match '^(backend\.env(\..*)?|\.env(\..*)?)$|\.(pem|key|pfx|p12)$') { continue }
            $path="examples/$folder/$($file.Name)"
            Add-MITQFile $path $path
        }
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
