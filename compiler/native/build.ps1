param([ValidateSet(0,1,2,3,4)][int]$Target=$(if ($env:OS -eq 'Windows_NT') { 1 } elseif ($IsMacOS) { if ([Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString() -eq "Arm64") { 4 } else { 3 } } elseif ([Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString() -eq 'Arm64') { 2 } else { 0 }))
$ErrorActionPreference='Stop'
Push-Location (Join-Path $PSScriptRoot '../..')
try {
    $dir=".tools/native/$([guid]::NewGuid().ToString('N'))"
    New-Item -ItemType Directory -Force $dir | Out-Null
    $frontend=[IO.File]::ReadAllText("$PWD/compiler/compiler.mtq").Replace("`r","")
    $vm=$frontend.Substring($frontend.IndexOf('fn interpretFunction('))
    $vm=$vm.Substring(0,$vm.IndexOf('source=__io("source")'))
    $frontend=$frontend.Substring(0,$frontend.IndexOf('target=__io("target")'))
    $kernel=[IO.File]::ReadAllLines("$PSScriptRoot/gc.mtq")+[IO.File]::ReadAllLines("$PSScriptRoot/sequences.mtq")+[IO.File]::ReadAllLines("$PSScriptRoot/kernel.mtq")
    $client=[IO.File]::ReadAllText("$PWD/src/webview/client.js").Replace("`r","").Replace('\','\\').Replace('"','\"').Replace("`n",'\n')
    $kernel=foreach ($line in $kernel) {
        if ($line.StartsWith("fn pathArg(")) {
            "// begin common"
            [IO.File]::ReadAllLines("$PSScriptRoot/common.mtq")
            "// end feature"
            "// begin db"
            [IO.File]::ReadAllLines("$PSScriptRoot/db.mtq")
            "// end feature"
            "// begin json"
            [IO.File]::ReadAllLines("$PSScriptRoot/json.mtq")
            "// end feature"
            "// begin http"
            foreach ($part in "http","storage") { [IO.File]::ReadAllLines("$PSScriptRoot/$part.mtq") }
            "// end feature"
            "// begin auth"
            [IO.File]::ReadAllLines("$PSScriptRoot/auth-crypto.mtq")
            [IO.File]::ReadAllLines("$PSScriptRoot/auth.mtq")
            "// end feature"
            "// begin WebView"
            foreach ($file in "bridge","windows","unix","bundle") {
                foreach ($row in [IO.File]::ReadAllLines("$PSScriptRoot/$file.mtq")) { $row.Replace("@CLIENT@",$client) }
            }
            "// choose Unix adapter"
            [IO.File]::ReadAllLines("$PSScriptRoot/linux.mtq")
            "// choose Darwin adapter"
            [IO.File]::ReadAllLines("$PSScriptRoot/darwin.mtq")
            "// end Unix adapter"
            "// end WebView"
        }
        if ($line.StartsWith("fn configure(")) { [IO.File]::ReadAllLines("$PSScriptRoot/pack.mtq"); [IO.File]::ReadAllLines("$PSScriptRoot/packages.mtq"); [IO.File]::ReadAllLines("$PSScriptRoot/sign.mtq") }
        $line
    }
    # Include file access and compiler buffers only for compiler sources.
    $lines=foreach ($line in $kernel) {
        if ($line -eq "// begin common") { 'if withWeb or withHttp or withDb {'; continue }
        if ($line -eq "// begin db") { 'if withDb {'; continue }
        if ($line -eq "// begin json") { 'if withHttp or withDb {'; continue }
        if ($line -eq "// begin auth") { 'if withAuth {'; continue }
        if ($line -eq "// begin http") { 'if withHttp {'; continue }
        if ($line -eq "// end feature") { '}'; continue }
        if ($line -eq "// begin WebView") { 'if withWeb {'; continue }
        if ($line -eq "// end WebView") { '}'; continue }
        if ($line -eq "// choose Unix adapter") { 'if os==0 or os==2 {'; continue }
        if ($line -eq "// choose Darwin adapter") { '} else { if os>=3 {'; continue }
        if ($line -eq "// end Unix adapter") { '} }'; continue }
        $unixOnly = $line.EndsWith('// unix-only')
        if ($unixOnly) { 'if os!=1 {' }
        if ($line.EndsWith('// linux-only')) { 'if os==0 or os==2 {' }
        $webOnly = $line.EndsWith('// web-only')
        if ($line.EndsWith("// db-only")) { 'if withDb {' }
        if ($line.EndsWith("// auth-only")) { 'if withAuth {' }
        if ($line.EndsWith("// http-only")) { 'if withHttp {' }
        if ($line.EndsWith("// common-only")) { 'if withWeb or withHttp or withDb {' }
        if ($webOnly) { 'if withWeb {' }
        if ($line.StartsWith('fn pathArg(') -or $line.Contains('if arity==65541')) { 'if tool {' }
        if ($line.StartsWith('fn newCell(')) { '}' }
        'put(kernel,"'+$line.Replace('\','\\').Replace('"','\"')+'\n")'
        if ($webOnly -or $unixOnly -or $line.EndsWith("// db-only") -or $line.EndsWith("// auth-only") -or $line.EndsWith("// http-only") -or $line.EndsWith("// common-only") -or $line.EndsWith('// linux-only') -or $line.Contains('if arity==65541')) { '}' }
    }
    $asm=[IO.File]::ReadAllText("$PSScriptRoot/elf.mtq").Replace("`r","") + "`n" + [IO.File]::ReadAllText("$PSScriptRoot/thunks.mtq").Replace("`r","") + "`n" + [IO.File]::ReadAllText("$PSScriptRoot/macho.mtq").Replace("`r","") + "`n" + [IO.File]::ReadAllText("$PSScriptRoot/cocoa.mtq").Replace("`r","") + "`n" + [IO.File]::ReadAllText("$PSScriptRoot/backend.mtq").Replace("`r","")
    $arm=[IO.File]::ReadAllText("$PSScriptRoot/arm64.mtq").Replace("`r","")
    $tool=@'
source=__io("source")
if size(source)>=3 and cut(source,0,3)=="\xef\xbb\xbf" { source=cut(source,3,size(source)) }
marker="// @mitq-compiler"
tool=false
if not running and size(source)>=size(marker) and cut(source,0,size(marker))==marker {
    endMarker=byte(source,size(marker))
    tool=endMarker==10 or endMarker==13 or endMarker<0
}
// A valid import always includes the literal identifier webview.
withAuth=tool or (not running and __io("locate",source,"auth",0)>=0)
withDb=tool or (not running and __io("locate",source,"db",0)>=0)
withForeign=withDb or withAuth
withHttp=withAuth or (not running and __io("locate",source,"http",0)>=0)
withWeb=tool or (not running and __io("locate",source,"webview",0)>=0)
'@
    $frontend+=[IO.File]::ReadAllText("$PSScriptRoot/strict.mtq").Replace("`r","")+"`n"
    $source=$frontend+"entries=vec()`n"+$vm+"`n"+$tool+"`nos=$Target`nkernel=vec()`n"+($lines -join "`n")+"`n"+$arm+"`n"+$asm
    [IO.File]::WriteAllText("$PWD/$dir/native.mtq",$source)
    $win = $env:OS -eq 'Windows_NT'
    $hostTarget = if ($win) { 1 } else { 0 }
    $suffix = if ($win) { '.exe' } else { '' }
    $hostName = if ($win) { 'mitq-native.exe' } else { 'mitq-native-linux-amd64' }
    $outName = if ($Target -eq 4) { "mitq-native-darwin-arm64" } elseif ($Target -eq 3) { "mitq-native-darwin-amd64" } elseif ($Target -eq 2) { 'mitq-native-linux-arm64' } elseif ($Target -eq 1) { 'mitq-native.exe' } else { 'mitq-native-linux-amd64' }
    if ($IsMacOS) {
        $hostTarget=3
        $hostName='mitq-native-darwin-amd64'
        if ([Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString() -eq 'Arm64') { $hostTarget=4; $hostName='mitq-native-darwin-arm64' }
    } elseif ($IsLinux -and [Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString() -eq 'Arm64') {
        $hostTarget=2
        $hostName='mitq-native-linux-arm64'
    } elseif ([Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString() -ne 'X64') { throw 'Use a supported host' }
    $seed = Join-Path $PWD "dist/$hostName"
    if (-not (Test-Path $seed)) { throw "Provide the previous native compiler in dist/$hostName" }
    & $seed build "$dir/native.mtq" -o "$dir/seed$suffix"
    if ($LASTEXITCODE) { throw 'Seed failed' }
    & "./$dir/seed$suffix" build "$dir/native.mtq" -o "$dir/first$suffix"
    if ($LASTEXITCODE) { throw 'Native compiler failed' }
    Write-Host $dir
    if ($Target -eq $hostTarget) {
        & "./$dir/first$suffix" build "$dir/native.mtq" -o "$dir/second$suffix"
        if ($LASTEXITCODE) { throw "Self-build failed: $LASTEXITCODE" }
        if ((Get-FileHash "$dir/first$suffix").Hash -ne (Get-FileHash "$dir/second$suffix").Hash) { throw 'Bootstrap mismatch' }
        Write-Host 'Native bootstrap matched'
    }
    Copy-Item -LiteralPath "$dir/first$suffix" -Destination "dist/$outName" -Force
    Copy-Item -LiteralPath "$dir/native.mtq" -Destination "dist/$outName.mtq" -Force
    # Existing launchers keep using dist/mitq.exe or dist/mitq-<os>-<arch>.
    $defaultName=$outName.Replace('mitq-native','mitq')
    Copy-Item -LiteralPath "dist/$outName" -Destination "dist/$defaultName" -Force
    if ($Target -eq 1) { Copy-Item -LiteralPath "dist/$outName" -Destination "dist/mitqc.exe" -Force }
} finally { Pop-Location }
