$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing

$outDir = Join-Path $PSScriptRoot '..\assets'
$outDir = [System.IO.Path]::GetFullPath($outDir)
if (-not (Test-Path $outDir)) {
  New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}

function New-RoundedRectPath {
  param(
    [float]$X,
    [float]$Y,
    [float]$Width,
    [float]$Height,
    [float]$Radius
  )
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $Radius * 2.0
  $path.AddArc($X, $Y, $d, $d, 180, 90)
  $path.AddArc($X + $Width - $d, $Y, $d, $d, 270, 90)
  $path.AddArc($X + $Width - $d, $Y + $Height - $d, $d, $d, 0, 90)
  $path.AddArc($X, $Y + $Height - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function Render-AppIcon {
  param([int]$Size)

  $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  $s = [float]$Size
  $pad = $s * 0.04
  $rectSize = $s - ($pad * 2.0)
  $radius = $rectSize * 0.24

  # Rounded square with diagonal gradient: #3b82f6 -> #6366f1 -> #22d3ee
  $bgPath = New-RoundedRectPath -X $pad -Y $pad -Width $rectSize -Height $rectSize -Radius $radius
  $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.PointF($pad, $pad)),
    (New-Object System.Drawing.PointF(($pad + $rectSize), ($pad + $rectSize))),
    [System.Drawing.Color]::FromArgb(255, 59, 130, 246),
    [System.Drawing.Color]::FromArgb(255, 34, 211, 238)
  )
  $blend = New-Object System.Drawing.Drawing2D.ColorBlend
  $blend.Colors = @(
    [System.Drawing.Color]::FromArgb(255, 59, 130, 246),
    [System.Drawing.Color]::FromArgb(255, 99, 102, 241),
    [System.Drawing.Color]::FromArgb(255, 34, 211, 238)
  )
  $blend.Positions = [float[]]@(0.0, 0.5, 1.0)
  $grad.InterpolationColors = $blend
  $g.FillPath($grad, $bgPath)

  # Subtle inner highlight border
  $borderPenWidth = [math]::Max(1.0, $s * 0.012)
  $borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(65, 255, 255, 255), $borderPenWidth)
  $g.DrawPath($borderPen, $bgPath)
  $borderPen.Dispose()
  $grad.Dispose()
  $bgPath.Dispose()

  # Crisp white stacked-layers emblem (matches Lucide Layers icon)
  $cx = $s * 0.5
  $strokeWidth = [math]::Max(1.5, $s * 0.068)
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, $strokeWidth)
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round

  $halfW = $s * 0.285
  $diamondHalfH = $s * 0.135
  $topY = $s * 0.345

  # Top diamond
  $topPts = [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF($cx, ($topY - $diamondHalfH))),
    (New-Object System.Drawing.PointF(($cx + $halfW), $topY)),
    (New-Object System.Drawing.PointF($cx, ($topY + $diamondHalfH))),
    (New-Object System.Drawing.PointF(($cx - $halfW), $topY))
  )
  $topBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(55, 255, 255, 255))
  $g.FillPolygon($topBrush, $topPts)
  $topBrush.Dispose()
  $g.DrawPolygon($pen, $topPts)

  # Middle chevron layer
  $midY = $s * 0.505
  $midPts = [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF(($cx - $halfW), $midY)),
    (New-Object System.Drawing.PointF($cx, ($midY + $diamondHalfH))),
    (New-Object System.Drawing.PointF(($cx + $halfW), $midY))
  )
  $g.DrawLines($pen, $midPts)

  # Bottom chevron layer
  $botY = $s * 0.655
  $botPts = [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF(($cx - $halfW), $botY)),
    (New-Object System.Drawing.PointF($cx, ($botY + $diamondHalfH))),
    (New-Object System.Drawing.PointF(($cx + $halfW), $botY))
  )
  $g.DrawLines($pen, $botPts)

  $pen.Dispose()
  $g.Dispose()
  return $bmp
}

function Get-PngBytes {
  param([System.Drawing.Bitmap]$Bitmap)
  $ms = New-Object System.IO.MemoryStream
  $Bitmap.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $ms.ToArray()
  $ms.Dispose()
  return ,$bytes
}

# Save 1024x1024 PNG (required >=512x512 for macOS electron-builder)
$pngBmp = Render-AppIcon -Size 1024
$pngPath = Join-Path $outDir 'icon.png'
$pngBmp.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
$pngBmp.Dispose()

# Build multi-resolution ICO with PNG-compressed frames: 16, 32, 48, 256
$sizes = @(16, 32, 48, 256)
$frames = @()
foreach ($sz in $sizes) {
  $b = Render-AppIcon -Size $sz
  [byte[]]$bytes = Get-PngBytes -Bitmap $b
  $b.Dispose()
  $frames += [PSCustomObject]@{
    Size  = $sz
    Bytes = $bytes
  }
}

$icoPath = Join-Path $outDir 'icon.ico'
$fs = New-Object System.IO.FileStream($icoPath, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write)
$bw = New-Object System.IO.BinaryWriter($fs)

# ICONDIR header
$bw.Write([uint16]0)                  # reserved
$bw.Write([uint16]1)                  # type: 1 = ICO
$bw.Write([uint16]$frames.Count)      # image count

$offset = 6 + (16 * $frames.Count)
foreach ($f in $frames) {
  [byte[]]$imgBytes = $f.Bytes
  $dimByte = if ($f.Size -ge 256) { [byte]0 } else { [byte]$f.Size }
  $bw.Write($dimByte)                 # width
  $bw.Write($dimByte)                 # height
  $bw.Write([byte]0)                  # color palette
  $bw.Write([byte]0)                  # reserved
  $bw.Write([uint16]1)                # color planes
  $bw.Write([uint16]32)               # bits per pixel
  $bw.Write([uint32]$imgBytes.Length) # image data size
  $bw.Write([uint32]$offset)          # offset to image data
  $offset += $imgBytes.Length
}

foreach ($f in $frames) {
  [byte[]]$imgBytes = $f.Bytes
  $bw.Write($imgBytes, 0, $imgBytes.Length)
}

$bw.Flush()
$bw.Dispose()
$fs.Dispose()

Write-Output "Generated: $pngPath ($((Get-Item $pngPath).Length) bytes)"
Write-Output "Generated: $icoPath ($((Get-Item $icoPath).Length) bytes)"
