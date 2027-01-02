$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
$root=$PSScriptRoot
$items='.github','brand','compiler','docs','editor','examples','src','tests','vendor','dist','.gitignore','MITQ.code-workspace','main.mtq','install.ps1','build.ps1','package.ps1','README.md','README.ru.md','MITQ-Backend.zip'
$dest=Join-Path $root 'MITQ.zip'
$temp=Join-Path $root 'MITQ.new.zip'
$archive=[IO.Compression.ZipFile]::Open($temp,'Create')
try {
 foreach($item in $items) {
    $entry=Get-Item -LiteralPath (Join-Path $root $item) -Force
    $files=if($entry.PSIsContainer){Get-ChildItem -LiteralPath $entry.FullName -Recurse -File -Force}else{$entry}
    foreach($file in $files) {
        $name='MITQ/'+[IO.Path]::GetRelativePath($root,$file.FullName).Replace('\','/')
        if ($file.Name -in 'mitq-data.json','mitq-data.json.tmp'){continue}
        if ($file.Name -match '\.(sqlite3?|db)(-.*)?$'){continue}
        if ($file.Name -match '^(backend\.env(\..*)?|\.env(\..*)?)$|\.(pem|key|pfx|p12)$'){continue}
        if ($name -match '/\.git(/|$)|^MITQ/examples/check/|^MITQ/dist/testview(-compiler)?\.(exe|rt)$'){continue}
        if ($name -match '__pycache__|\.pyc?$'){throw "Unexpected source $name"}
        $part=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file.FullName,$name)
        if ($name -match '^MITQ/dist/(legacy/)?mitq-((linux|darwin)-|native-(linux|darwin)-(amd64|arm64)$)') { $part.ExternalAttributes=493 -shl 16 }
    }
 }
} finally {$archive.Dispose()}
$check=[IO.Compression.ZipFile]::OpenRead($temp)
try {
 foreach ($item in 'compiler/native/strict.mtq','tests/strict.mjs','examples/strict.mtq','README.ru.md','compiler/native/kernel.mtq','compiler/native/backend.mtq','compiler/native/arm64.mtq','tests/freestanding.mjs','src/abi.h','src/runner.c','compiler/compiler.mtq','src/host.h','src/package_io.h','src/templates.h','src/module_name.h','dist/mitqc.exe','tests/selfhost.mjs','src/webview/windows.h','src/webview/macos.h','src/webview/linux.h','dist/WebView2Loader.dll','dist/WebView2-LICENSE.txt','dist/WebView2-NOTICE.txt','vendor/webview2/WebView2.h','dist/mitq.exe','dist/mitq-linux-amd64','dist/mitq-linux-arm64','dist/mitq-darwin-amd64','dist/mitq-darwin-arm64','editor/mitq.vsix'){
    if(!$check.GetEntry("MITQ/$item")){throw "Missing $item"}
 }
 Write-Host "MITQ.zip:" $check.Entries.Count "files"
} finally {$check.Dispose()}
[IO.File]::Move($temp,$dest,$true)
