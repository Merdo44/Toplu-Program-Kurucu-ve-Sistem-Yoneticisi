# Test the embedded PowerShell classification with synthetic records only.
$ErrorActionPreference = 'Stop'
$source = Get-Content "$PSScriptRoot\..\electron\services\monitorService.ts" -Raw -Encoding UTF8
$start = $source.IndexOf("`$trust = 'unknown'")
$end = $source.IndexOf('[PSCustomObject]@{', $start)
if ($start -lt 0 -or $end -le $start) { throw 'Missing trust classification' }
$classify = [scriptblock]::Create($source.Substring($start,$end-$start).Replace('\\','\'))
function Get-AuthenticodeSignature {
  param($LiteralPath,$ErrorAction)
  if ($status -eq 'error') { throw 'Mock failure' }
  [pscustomobject]@{ Status=$status; SignerCertificate=[pscustomobject]@{Subject='CN=Microsoft'} }
}
$cases = @(
  @(73,'C:\Windows\test.exe','NotSigned','unknown'),
  @(73,'C:\Windows\test.exe','error','unknown'),
  @(73,'C:\Windows\test.exe','Valid','signed'),
  @(73,'C:\Users\Demo\Downloads\test.exe','NotSigned','suspicious'),
  @(73,'','error','unknown'),
  @(4,'','error','system')
)
foreach ($record in $cases) {
  $id,$p,$status,$expected=$record
  $sigCache=@{}
  [pscustomobject]@{Id=$id; ProcessName='svchost'} | ForEach-Object {
    . $classify
    if ($trust -ne $expected) { throw "Expected $expected, got $trust" }
  }
}
'6 simulated process label checks passed'
