# Draws the extension icons (16, 48, 128 PNG) into extension/icons/ with Windows System.Drawing.
Add-Type -AssemblyName System.Drawing

$out = Join-Path (Get-Location) 'extension\icons'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$green = [System.Drawing.Color]::FromArgb(255, 5, 150, 105)

function New-ExtIcon([int]$size, [string]$name) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.Clear([System.Drawing.Color]::Transparent)

  $brush = New-Object System.Drawing.SolidBrush $green
  $r = [Math]::Max(2, [int]($size * 0.22))
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc(0, 0, 2 * $r, 2 * $r, 180, 90)
  $path.AddArc($size - 2 * $r, 0, 2 * $r, 2 * $r, 270, 90)
  $path.AddArc($size - 2 * $r, $size - 2 * $r, 2 * $r, 2 * $r, 0, 90)
  $path.AddArc(0, $size - 2 * $r, 2 * $r, 2 * $r, 90, 90)
  $path.CloseFigure()
  $g.FillPath($brush, $path)

  $font = New-Object System.Drawing.Font('Segoe UI Symbol', [single]($size * 0.84), [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $format = New-Object System.Drawing.StringFormat
  $format.Alignment = 'Center'
  $format.LineAlignment = 'Center'
  $white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)
  $rect = New-Object System.Drawing.RectangleF 0, ([single]($size * 0.04)), $size, $size
  $g.DrawString([string][char]0x265E, $font, $white, $rect, $format)

  $bmp.Save((Join-Path $out $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  Write-Output "wrote $name"
}

New-ExtIcon 16 'icon-16.png'
New-ExtIcon 48 'icon-48.png'
New-ExtIcon 128 'icon-128.png'
