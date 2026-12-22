$ErrorActionPreference = 'Stop'

$sourceFile = 'c:\projem\legacy\SystemManagerPro.ps1'
$logosDir = 'c:\projem\logolar'
$outputFile = 'c:\projem\src\data\catalog.json'

if (-not (Test-Path $sourceFile)) {
    throw "Source file not found: $sourceFile"
}

$tokens = $null
$errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($sourceFile, [ref]$tokens, [ref]$errors)

function Unwrap-String([object]$expr) {
    if ($null -eq $expr) { return $null }
    if ($expr -is [System.Management.Automation.Language.StringConstantExpressionAst]) {
        return $expr.Value
    }
    if ($expr -is [System.Management.Automation.Language.ExpandableStringExpressionAst]) {
        $val = $expr.Value
        if ($val -match '\$\(') { return '' }
        return $val
    }
    return $expr.Extent.Text.Trim('"', "'")
}

function Convert-AstValue([object]$astNode) {
    if ($null -eq $astNode) { return $null }
    if ($astNode -is [System.Management.Automation.Language.PipelineAst]) {
        if ($astNode.PipelineElements.Count -eq 1) {
            return Convert-AstValue $astNode.PipelineElements[0]
        }
    }
    if ($astNode -is [System.Management.Automation.Language.CommandExpressionAst]) {
        return Convert-AstValue $astNode.Expression
    }
    if ($astNode -is [System.Management.Automation.Language.StringConstantExpressionAst]) {
        return $astNode.Value
    }
    if ($astNode -is [System.Management.Automation.Language.ExpandableStringExpressionAst]) {
        $val = $astNode.Value
        if ($val -match '\$\(') { return '' }
        return $val
    }
    if ($astNode -is [System.Management.Automation.Language.ConstantExpressionAst]) {
        return $astNode.Value
    }
    if ($astNode -is [System.Management.Automation.Language.ArrayExpressionAst]) {
        $items = @()
        if ($astNode.SubExpression -and $astNode.SubExpression.Statements) {
            foreach ($stmt in $astNode.SubExpression.Statements) {
                $val = Convert-AstValue $stmt
                if ($val -is [array]) { $items += $val }
                elseif ($null -ne $val) { $items += $val }
            }
        }
        return ,$items
    }
    if ($astNode -is [System.Management.Automation.Language.ArrayLiteralAst]) {
        $items = @()
        foreach ($el in $astNode.Elements) {
            $items += (Convert-AstValue $el)
        }
        return ,$items
    }
    if ($astNode -is [System.Management.Automation.Language.HashtableAst]) {
        $ht = @{}
        foreach ($kv in $astNode.KeyValuePairs) {
            $k = Unwrap-String $kv.Item1
            $v = Convert-AstValue $kv.Item2
            $ht[$k] = $v
        }
        return $ht
    }
    return $null
}

$assignments = $ast.FindAll({
    param($node)
    $node -is [System.Management.Automation.Language.AssignmentStatementAst]
}, $true)

$localLogosMap = @{}
$knowledgeBase = @{}
$rawApps = @()

foreach ($a in $assignments) {
    $lhs = $a.Left.Extent.Text
    if ($lhs -eq '$global:localLogosMap') {
        $localLogosMap = Convert-AstValue $a.Right
    } elseif ($lhs -eq '$global:appKnowledgeBase') {
        $knowledgeBase = Convert-AstValue $a.Right
    } elseif ($lhs -eq '$global:apps') {
        $rawApps = Convert-AstValue $a.Right
    }
}

$logoFiles = @{}
Get-ChildItem -Path $logosDir -File | ForEach-Object {
    $logoFiles[$_.Name.ToLowerInvariant()] = $_.Name
}

function Resolve-LocalLogo([string]$name, [string]$slug, [string]$iconUrl) {
    if ($localLogosMap.ContainsKey($name)) {
        $candidates = $localLogosMap[$name]
        if ($candidates -is [string]) { $candidates = @($candidates) }
        foreach ($c in $candidates) {
            if ($c) {
                $key = $c.ToLowerInvariant()
                if ($logoFiles.ContainsKey($key)) { return $logoFiles[$key] }
            }
        }
    }
    if ($slug) {
        foreach ($ext in @('.png', '.svg', '.ico', '.jpg', '.webp')) {
            $key = ($slug + $ext).ToLowerInvariant()
            if ($logoFiles.ContainsKey($key)) { return $logoFiles[$key] }
        }
    }
    $cleanName = ($name -replace '[^a-zA-Z0-9]', '_').ToLowerInvariant()
    foreach ($ext in @('.png', '.svg')) {
        if ($logoFiles.ContainsKey($cleanName + $ext)) { return $logoFiles[$cleanName + $ext] }
    }
    return $null
}

$validCategories = @('Browsers', 'Games', 'Dev', 'Hardware', 'Security', 'Tools', 'Runtimes')

function Map-Category([string]$cat, [string]$kbCat) {
    if ($validCategories -contains $cat) { return $cat }
    $src = if ($kbCat) { $kbCat } else { $cat }
    if ($src -match 'Sosyal|Mesaj|Iletisim|Haber|Kariyer|Tarayici') { return 'Browsers' }
    if ($src -match 'Yayin|Eglence|Spor|Sinema|TV|Oyun|Medya') { return 'Games' }
    if ($src -match 'Gelistir|Kod|AI|Dev') { return 'Dev' }
    if ($src -match 'Donanim|Surucu|Disk') { return 'Hardware' }
    if ($src -match 'Guvenlik|Antivirus') { return 'Security' }
    if ($src -match 'Runtime|Kutuphane|NET|Visual C') { return 'Runtimes' }
    return 'Tools'
}

$catalog = @()
$seenIds = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
$seenNames = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)

foreach ($app in $rawApps) {
    if (-not $app -or -not $app['Name']) { continue }
    $name = [string]$app['Name']
    $wingetId = [string]($app['Id'])
    if (-not $wingetId) { $wingetId = [string]($app['NormalId']) }
    if (-not $wingetId) { $wingetId = [string]($app['StoreId']) }

    $kb = if ($knowledgeBase.ContainsKey($name)) { $knowledgeBase[$name] } else { @{} }
    $storeId = if ($app['StoreId']) { [string]$app['StoreId'] } elseif ($kb['StoreId']) { [string]$kb['StoreId'] } else { '' }
    $normalId = if ($app['NormalId']) { [string]$app['NormalId'] } elseif ($wingetId -and $wingetId -notmatch '^9[A-Z0-9]{11}$' -and $wingetId -notmatch '^XP[A-Z0-9]{12}$') { $wingetId } else { '' }
    $hasDual = ($app['HasDual'] -eq '1') -or ($normalId -and $storeId -and $normalId -ne $storeId)
    $storeOnly = ($app['StoreOnly'] -eq '1') -or (-not $normalId -and [bool]$storeId)
    $cat = Map-Category ([string]$app['Cat']) ([string]$kb['Category'])
    $iconUrl = [string]($app['IconUrl'])
    if (-not $iconUrl) { $iconUrl = [string]($app['DirectUrl']) }
    if ($iconUrl -match '\$\(') { $iconUrl = '' }
    $localLogo = Resolve-LocalLogo $name ([string]$app['Slug']) $iconUrl

    $features = @()
    if ($kb['Features']) {
        $f = $kb['Features']
        if ($f -is [string]) { $features = @($f) }
        else { $features = @($f | ForEach-Object { [string]$_ } | Where-Object { $_ }) }
    }

    $idSlug = ($name -replace '[^a-zA-Z0-9]+', '-').Trim('-').ToLowerInvariant()
    $entryId = if ($wingetId) { $wingetId } else { $idSlug }
    if ($seenIds.Contains($entryId)) { $entryId = "$entryId-$idSlug" }
    [void]$seenIds.Add($entryId)
    [void]$seenNames.Add($name)

    $catalog += [ordered]@{
        id           = $entryId
        name         = $name
        category     = $cat
        wingetId     = $wingetId
        storeId      = $storeId
        normalId     = $normalId
        hasDual      = [bool]$hasDual
        storeOnly    = [bool]$storeOnly
        downloadUrl  = [string]$app['DownloadUrl']
        exePath      = [string]$app['ExePath']
        registryName = [string]$app['RegistryName']
        serviceName  = [string]$app['ServiceName']
        slug         = [string]$app['Slug']
        domain       = [string]$app['Domain']
        iconUrl      = $iconUrl
        localLogo    = $localLogo
        description  = [string]$app['Desc']
        details      = [string]$kb['Details']
        publisher    = [string]$kb['Publisher']
        officialUrl  = [string]$kb['OfficialUrl']
        features     = $features
    }
}

# Add KnowledgeBase-only apps that have a valid WingetId/StoreId and weren't in $global:apps
foreach ($kbKey in ($knowledgeBase.Keys | Sort-Object)) {
    if ($seenNames.Contains($kbKey)) { continue }
    $kb = $knowledgeBase[$kbKey]
    if (-not $kb) { continue }
    $wId = [string]$kb['WingetId']
    $sId = [string]$kb['StoreId']
    if (-not $wId -and -not $sId) { continue }
    $primaryId = if ($wId) { $wId } else { $sId }
    if ($seenIds.Contains($primaryId)) { continue }
    $localLogo = Resolve-LocalLogo $kbKey '' ''
    if (-not $localLogo) { continue }

    $features = @()
    if ($kb['Features']) {
        $f = $kb['Features']
        if ($f -is [string]) { $features = @($f) }
        else { $features = @($f | ForEach-Object { [string]$_ } | Where-Object { $_ }) }
    }

    $cat = Map-Category '' ([string]$kb['Category'])
    $isStore = $primaryId -match '^9[A-Z0-9]{11}$' -or $primaryId -match '^XP[A-Z0-9]{12}$'

    [void]$seenIds.Add($primaryId)
    [void]$seenNames.Add($kbKey)

    $catalog += [ordered]@{
        id           = $primaryId
        name         = $kbKey
        category     = $cat
        wingetId     = $primaryId
        storeId      = $sId
        normalId     = if ($isStore) { '' } else { $primaryId }
        hasDual      = $false
        storeOnly    = $isStore
        downloadUrl  = ''
        exePath      = ''
        registryName = ''
        serviceName  = ''
        slug         = ($kbKey -replace '[^a-zA-Z0-9]+', '').ToLowerInvariant()
        domain       = ''
        iconUrl      = ''
        localLogo    = $localLogo
        description  = if ($kb['Type']) { [string]$kb['Type'] } else { [string]$kb['Category'] }
        details      = [string]$kb['Details']
        publisher    = [string]$kb['Publisher']
        officialUrl  = [string]$kb['OfficialUrl']
        features     = $features
    }
}

$json = $catalog | ConvertTo-Json -Depth 6
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($outputFile, $json, $utf8NoBom)

$withLogo = ($catalog | Where-Object { $_.localLogo }).Count
Write-Host "Extracted $($catalog.Count) apps ($withLogo with local logos) to $outputFile"
$catalog | Group-Object category | Sort-Object Count -Descending | Format-Table Name, Count -AutoSize
