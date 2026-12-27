$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
$root=$PSScriptRoot
$items='.github','brand','docs','editor','examples','src','tests','vendor','dist','.gitignore','MITQ.code-workspace','main.mtq','install.ps1','build.ps1','package.ps1','README.md'
$dest=Join-Path $root 'MITQ.zip'
$temp=Join-Path $root 'MITQ.new.zip'
$archive=[IO.Compression.ZipFile]::Open($temp,'Create')
try {
 foreach($item in $items) {
    $entry=Get-Item -LiteralPath (Join-Path $root $item) -Force
    $files=if($entry.PSIsContainer){Get-ChildItem -LiteralPath $entry.FullName -Recurse -File -Force}else{$entry}
    foreach($file in $files) {
        $name='MITQ/'+[IO.Path]::GetRelativePath($root,$file.FullName).Replace('\','/')
        if ($name -match '/\.git(/|$)'){continue}
        if ($name -match '__pycache__|\.pyc?$'){throw "Unexpected source $name"}
        $part=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file.FullName,$name)
        if ($name -match '^MITQ/dist/mitq-(linux|darwin)-') { $part.ExternalAttributes=493 -shl 16 }
    }
 }
} finally {$archive.Dispose()}
$check=[IO.Compression.ZipFile]::OpenRead($temp)
try {
 foreach ($item in 'src/webview/windows.h','src/webview/macos.h','src/webview/linux.h','dist/WebView2Loader.dll','dist/WebView2-LICENSE.txt','dist/WebView2-NOTICE.txt','vendor/webview2/WebView2.h','dist/mitq.exe','editor/mitq.vsix'){
    if(!$check.GetEntry("MITQ/$item")){throw "Missing $item"}
 }
 Write-Host "MITQ.zip:" $check.Entries.Count "files"
} finally {$check.Dispose()}
[IO.File]::Move($temp,$dest,$true)
