param([string]$Preview)
$ErrorActionPreference='Stop'
$src=Get-Content "$PSScriptRoot\..\electron\services\updaterService.ts" -Raw -Encoding UTF8
$code=[regex]::Match($src,'(?s)const dialogContent = `(.*?)`;').Groups[1].Value
if (!$code.Contains('function Show-UpdateStage')) { throw 'Missing stage display' }
$code=$code.Replace('${escPath(targetVer)}','5.10.19').Replace('${escPath(app.getVersion())}','5.10.18') -replace '\$\{escPath\(\w+\)\}', 'test'
[void][scriptblock]::Create($code)
. ([scriptblock]::Create(($code -split '# Begin polling')[0]))
foreach ($i in 0..2) {
  Show-UpdateStage $i
  if ($form.FindName("Step$i").Foreground.ToString() -ne '#FFFAFAFA') {throw "Stage $i"}
}
Show-UpdateStage 1
if ($Preview) {
  $panel=$form.Content
  $panel.Measure([Windows.Size]::new(448,252))
  $panel.Arrange([Windows.Rect]::new(0,0,448,252))
  $panel.UpdateLayout()
  $img=[Windows.Media.Imaging.RenderTargetBitmap]::new(448,252,96,96,[Windows.Media.PixelFormats]::Pbgra32)
  $img.Render($panel)
  $enc=[Windows.Media.Imaging.PngBitmapEncoder]::new()
  $enc.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($img))
  $out=[IO.File]::Create($Preview)
  try {$enc.Save($out)} finally {$out.Dispose()}
}
$form.Close()
'3 update stages passed'
