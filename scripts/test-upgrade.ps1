$ErrorActionPreference='Stop'
$src=Get-Content "$PSScriptRoot\..\electron\services\updaterService.ts" -Raw -Encoding UTF8
$body=[regex]::Match($src,'(?s)function Select-UpdatedExe.*?\n}').Value
if (!$body){throw 'Missing version verification'}
. ([scriptblock]::Create($body))
$old=Join-Path $PSHOME 'powershell.exe'
if (!(Test-Path $old)){$old=Join-Path $PSHOME 'pwsh.exe'}
$ver=(Get-Item $old).VersionInfo
$target="$($ver.FileMajorPart).$($ver.FileMinorPart).$($ver.FileBuildPart)"
if ((Select-UpdatedExe 0 $target @('missing',$old)) -ne $old){throw 'target'}
if (Select-UpdatedExe 1 $target @($old)){throw 'nonzero exit'}
if (Select-UpdatedExe 0 '99.0.0' @($old)){throw 'stale'}
if (Select-UpdatedExe 0 $target @('missing')){throw 'missing'}
if ($src -notmatch 'UPDATE_READY' -or $src.Contains('Remove-Item -LiteralPath $legacyDir')){throw 'handoff'}
'5 upgrade checks passed'
