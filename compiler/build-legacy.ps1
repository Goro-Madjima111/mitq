param([switch]$RebuildRuntime)
$ErrorActionPreference = "Stop"
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (-not $RebuildRuntime) {
        # Rebuild the interpreter and compiler with the installed platform ABI.
        $binary = "mitq.exe"
        if ($IsLinux -or $IsMacOS) {
            $os = if ($IsLinux) { "linux" } else { "darwin" }
            $arch = switch ([Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString()) {
                "X64" { "amd64" }
                "Arm64" { "arm64" }
                default { throw "Unsupported MITQ architecture" }
            }
            $binary = "mitq-$os-$arch"
        }
        $seed = Join-Path $PWD "dist/legacy/$binary"
        if (-not (Test-Path -LiteralPath $seed)) { throw "Missing MITQ bootstrap executable $seed" }
        $work = Join-Path $PWD ".tools/bootstrap-$([guid]::NewGuid().ToString('N'))"
        $first = Join-Path $work "first/$binary"
        $second = Join-Path $work "second/$binary"
        New-Item -ItemType Directory -Force -Path "$work/first","$work/second" | Out-Null
        & $seed build compiler/compiler.mtq -o $first
        if ($LASTEXITCODE) { throw 'Initial build failed' }
        & $first build compiler/compiler.mtq -o $second
        if ($LASTEXITCODE) { throw 'Self-hosted build failed' }
        if ((Get-FileHash $first).Hash -ne (Get-FileHash $second).Hash) { throw 'Bootstrap mismatch' }
        & $second examples/order.mtq
        if ($LASTEXITCODE) { throw 'Interpreter smoke test failed' }
        Copy-Item -LiteralPath $second -Destination $seed -Force
        if ($binary -eq 'mitq.exe') { Copy-Item -LiteralPath $second -Destination dist/legacy/mitqc.exe -Force }
        Write-Host "Verified and rebuilt $binary"
        return
    }
    $zig = if (Test-Path .tools/ziglang/zig.exe) { ".tools/ziglang/zig.exe" } else { "zig" }
    $env:ZIG_GLOBAL_CACHE_DIR = Join-Path $PSScriptRoot ".zig-cache"
    New-Item -ItemType Directory -Force dist/legacy | Out-Null
    Copy-Item vendor/webview2/WebView2Loader.dll dist/legacy/
    Copy-Item vendor/webview2/LICENSE.txt dist/legacy/WebView2-LICENSE.txt
    Copy-Item vendor/webview2/NOTICE.txt dist/legacy/WebView2-NOTICE.txt
    $targets = [ordered]@{
        "x86_64-windows-gnu" = "mitq.exe"
        "x86_64-linux-gnu.2.28" = "mitq-linux-amd64"
        "aarch64-linux-gnu.2.28" = "mitq-linux-arm64"
        "aarch64-macos" = "mitq-darwin-arm64"
        "x86_64-macos" = "mitq-darwin-amd64"
    }
    $emit = ".zig-cache/emit-$([guid]::NewGuid().ToString('N'))"
    New-Item -ItemType Directory -Path $emit | Out-Null
    foreach ($abi in 0,1,2) {
        & .\dist\legacy\mitq.exe emit compiler/compiler.mtq $abi "$emit/$abi.code" "$emit/$abi.data"
        if ($LASTEXITCODE) { throw "MITQ bootstrap failed for ABI $abi" }
    }
    foreach ($target in $targets.Keys) {
        Write-Host $target
        $libs = if ($target -like "*windows*") { @("-lshell32","-luser32","-lole32","-luuid","-lshlwapi") } elseif ($target -like "*linux*") { @("-ldl","-lm") } else { @() }
        $pack = ".zig-cache/$($targets[$target]).templates"
        $writer = [IO.BinaryWriter]::new([IO.File]::Create((Join-Path $PWD $pack)))
        try {
            foreach ($variant in 8192,131072,2097152,33554432,-524288,-2097152,-33554432) {
                $capacity = [math]::Abs($variant)
                $extra = if ($variant -lt 0) { @("-DMITQ_COMPILER_RUNTIME") } else { @() }
                $rt = ".zig-cache/$($targets[$target])-$variant.rt"
                & $zig cc -target $target -std=c11 -Os -s "-DMTQ_CAPACITY=$capacity" $extra src/runner.c $libs -o $rt
                if ($LASTEXITCODE) { throw "Runtime build failed for $target" }
                $image = [IO.File]::ReadAllBytes((Join-Path $PWD $rt))
                $tag = 'MITQ-AOT-0001-RX'
                $start = [Text.Encoding]::ASCII.GetString($image,0,$image.Length-$capacity).IndexOf($tag,[StringComparison]::Ordinal)
                if ($start -lt 0) { throw "Missing text section for $target" }
                $head = $start + $tag.Length
                $tail = $image.Length - $head - $capacity
                $flags = if ($variant -lt 0) { $capacity -bor [int]::MinValue } else { $capacity }
                $writer.Write([int]$flags)
                $writer.Write([int]$head)
                $writer.Write([int]$tail)
                $writer.Write($image,0,$head)
                $writer.Write($image,$head+$capacity,$tail)
            }
        } finally { $writer.Dispose() }
        # An assembler .incbin is invisible to C dependency scanning.
        $digest = (Get-FileHash -LiteralPath $pack -Algorithm SHA256).Hash
        $inputPack = ".zig-cache/runtime-$digest.bin"
        Copy-Item -LiteralPath $pack -Destination $inputPack -Force
        $abi = if ($target -like "*windows*") { 1 } elseif ($target -like "aarch64*") { 2 } else { 0 }
        & $zig cc -target $target -std=c11 -Wall -Wno-unused-function -Os -s "-DMITQ_RUNTIME=$inputPack" "-DMITQ_TEXT=$emit/$abi.code" "-DMITQ_DATA=$emit/$abi.data" -DMITQ_COMPILER_RUNTIME src/runner.c $libs -o "dist/legacy/$($targets[$target])"
        if ($LASTEXITCODE) { throw "Build failed for $target" }
        $output = [IO.File]::ReadAllBytes((Join-Path $PWD "dist/legacy/$($targets[$target])"))
        $payload = [IO.File]::ReadAllBytes((Join-Path $PWD $pack))
        $latin = [Text.Encoding]::GetEncoding(28591)
        if ($latin.GetString($output).IndexOf($latin.GetString($payload),[StringComparison]::Ordinal) -lt 0) {
            throw "Runtime mismatch for $target"
        }
    }
    # Produce the Windows compiler with its own predecessor and check stability.
    $buildId = [guid]::NewGuid().ToString('N')
    $first = Join-Path $PWD ".zig-cache/first-$buildId.exe"
    $second = Join-Path $PWD ".zig-cache/second-$buildId.exe"
    & .\dist\legacy\mitq.exe build compiler/compiler.mtq -o $first
    if ($LASTEXITCODE) { throw 'Initial compiler build failed' }
    & $first build compiler/compiler.mtq -o $second
    if ($LASTEXITCODE) { throw 'Self-hosted compiler build failed' }
    if ((Get-FileHash $first).Hash -ne (Get-FileHash $second).Hash) {
        throw 'Bootstrap mismatch'
    }
    Copy-Item -LiteralPath $second -Destination dist/legacy/mitqc.exe -Force
} finally { Pop-Location }



