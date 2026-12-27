$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
$src = Join-Path $PSScriptRoot 'mitq'
$meta = Get-Content (Join-Path $src 'package.json') -Raw -Encoding utf8 | ConvertFrom-Json
$file = Join-Path $PSScriptRoot 'mitq.vsix'
$stream = [IO.File]::Create($file)
$zip = [IO.Compression.ZipArchive]::new($stream, 'Create')
function Add-PackageText([string]$Name,[string]$Content) {
    $writer = [IO.StreamWriter]::new($zip.CreateEntry($Name).Open())
    try { $writer.Write($Content) } finally { $writer.Dispose() }
}
try {
    foreach ($asset in Get-ChildItem -LiteralPath $src -File) {
        if ($asset.Extension -notin '.json','.svg','.png','.js') { continue }
        $target = $zip.CreateEntry("extension/$($asset.Name)").Open()
        $inputFile = $asset.OpenRead()
        try { $inputFile.CopyTo($target) } finally { $inputFile.Dispose(); $target.Dispose() }
    }
    Add-PackageText '[Content_Types].xml' @"
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="png" ContentType="image/png"/>
<Default Extension="svg" ContentType="image/svg+xml"/>
<Default Extension="json" ContentType="application/json"/>
<Default Extension="js" ContentType="application/javascript"/>
<Default Extension="vsixmanifest" ContentType="text/xml"/>
</Types>
"@
    Add-PackageText 'extension.vsixmanifest' @"
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
<Metadata>
<Identity Language="en-US" Id="$($meta.name)" Version="$($meta.version)" Publisher="$($meta.publisher)"/>
<DisplayName>$($meta.displayName)</DisplayName>
<Description xml:space="preserve">$([Security.SecurityElement]::Escape($meta.description))</Description>
<Icon>extension/icon.png</Icon>
<Categories>Programming Languages</Categories>
<Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="$($meta.engines.vscode)"/></Properties>
</Metadata>
<Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
<Dependencies/>
<Assets>
<Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
<Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/icon.png" Addressable="true"/>
</Assets>
</PackageManifest>
"@
} finally { $zip.Dispose(); $stream.Dispose() }
