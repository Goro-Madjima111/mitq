$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot
try {
    $zig = if (Test-Path .tools/ziglang/zig.exe) { ".tools/ziglang/zig.exe" } else { "zig" }
    $env:ZIG_GLOBAL_CACHE_DIR = Join-Path $PSScriptRoot ".zig-cache"
    New-Item -ItemType Directory -Force dist | Out-Null
    Copy-Item vendor/webview2/WebView2Loader.dll dist/
    Copy-Item vendor/webview2/LICENSE.txt dist/WebView2-LICENSE.txt
    Copy-Item vendor/webview2/NOTICE.txt dist/WebView2-NOTICE.txt
    $targets = [ordered]@{
        "x86_64-windows-gnu" = "mitq.exe"
        "x86_64-linux-gnu.2.28" = "mitq-linux-amd64"
        "aarch64-linux-gnu.2.28" = "mitq-linux-arm64"
        "aarch64-macos" = "mitq-darwin-arm64"
        "x86_64-macos" = "mitq-darwin-amd64"
    }
    foreach ($target in $targets.Keys) {
        Write-Host $target
        $libs = if ($target -like "*windows*") { @("-lshell32","-luser32","-lole32","-luuid","-lshlwapi") } elseif ($target -like "*linux*") { @("-ldl","-lm") } else { @() }
        & $zig cc -target $target -std=c11 -Wall -Wextra -Os -s src/main.c $libs -o "dist/$($targets[$target])"
        if ($LASTEXITCODE) { throw "Build failed for $target" }
    }
} finally { Pop-Location }



