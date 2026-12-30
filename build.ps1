param(
    [switch]$All,
    [switch]$Legacy,
    [switch]$RebuildRuntime
)
$ErrorActionPreference = 'Stop'
if ($Legacy -or $RebuildRuntime) {
    & "$PSScriptRoot/compiler/build-legacy.ps1" -RebuildRuntime:$RebuildRuntime
    return
}
& "$PSScriptRoot/compiler/native/build.ps1"
if ($All) {
    foreach ($target in 0,1,2,3,4) {
        & "$PSScriptRoot/compiler/native/build.ps1" -Target $target
    }
}
