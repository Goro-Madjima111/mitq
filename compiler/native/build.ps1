param([ValidateSet(0,1,2)][int]$Target=$(if ($env:OS -eq 'Windows_NT') { 1 } elseif ([Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString() -eq 'Arm64') { 2 } else { 0 }))
$ErrorActionPreference='Stop'
Push-Location (Join-Path $PSScriptRoot '../..')
try {
    $dir=".tools/native/$([guid]::NewGuid().ToString('N'))"
    New-Item -ItemType Directory -Force $dir | Out-Null
    $frontend=[IO.File]::ReadAllText("$PWD/compiler/compiler.mtq").Replace("`r","")
    $vm=$frontend.Substring($frontend.IndexOf('fn interpretFunction('))
    $vm=$vm.Substring(0,$vm.IndexOf('source=__io("source")'))
    $frontend=$frontend.Substring(0,$frontend.IndexOf('target=__io("target")'))
    $kernel=[IO.File]::ReadAllLines("$PSScriptRoot/kernel.mtq")
    # Include file access and compiler buffers only for compiler sources.
    $lines=foreach ($line in $kernel) {
        if ($line.StartsWith('fn pathArg(') -or $line.Contains('if arity==65541')) { 'if tool {' }
        if ($line.StartsWith('fn invoke(')) { '}' }
        'put(kernel,"'+$line.Replace('\','\\').Replace('"','\"')+'\n")'
        if ($line.Contains('if arity==65541')) { '}' }
    }
    $asm=[IO.File]::ReadAllText("$PSScriptRoot/backend.mtq").Replace("`r","")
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
'@
    $source=$frontend+"entries=vec()`n"+$vm+"`n"+$tool+"`nos=$Target`nkernel=vec()`n"+($lines -join "`n")+"`n"+$arm+"`n"+$asm
    [IO.File]::WriteAllText("$PWD/$dir/native.mtq",$source)
    $win = $env:OS -eq 'Windows_NT'
    $hostTarget = if ($win) { 1 } else { 0 }
    $suffix = if ($win) { '.exe' } else { '' }
    $hostName = if ($win) { 'mitq-native.exe' } else { 'mitq-native-linux-amd64' }
    $outName = if ($Target -eq 2) { 'mitq-native-linux-arm64' } elseif ($Target -eq 1) { 'mitq-native.exe' } else { 'mitq-native-linux-amd64' }
    if (-not $win -and -not $IsLinux) { throw 'Use Windows or Linux x64 for this build' }
    if ($IsLinux -and [Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString() -eq 'Arm64') {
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
} finally { Pop-Location }
