# Draws public/og.png (1200x630), the link preview for X and Telegram.
# Run from the project root: powershell -File scripts/make-og.ps1
Add-Type -AssemblyName System.Drawing
$W = 1200; $H = 630
$bmp = New-Object System.Drawing.Bitmap $W, $H
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'
$C = { param($hex, $a = 255) $c = [System.Drawing.ColorTranslator]::FromHtml($hex); [System.Drawing.Color]::FromArgb($a, $c) }

$g.Clear((& $C '#0b0a10'))
# soft purple / green glows
foreach ($glow in @(@(140, -60, 700, '#9945ff', 70), @(1060, 40, 640, '#14f195', 40))) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $r = $glow[2]; $path.AddEllipse($glow[0] - $r / 2, $glow[1] - $r / 2, $r, $r)
  $pb = New-Object System.Drawing.Drawing2D.PathGradientBrush $path
  $pb.CenterColor = (& $C $glow[3] $glow[4]); $pb.SurroundColors = @((& $C $glow[3] 0))
  $g.FillPath($pb, $path)
}

function SolBrush($x, $w) {
  $b = New-Object System.Drawing.Drawing2D.LinearGradientBrush ([System.Drawing.PointF]::new($x, 0)), ([System.Drawing.PointF]::new($x + $w, 0)), ([System.Drawing.Color]::Black), ([System.Drawing.Color]::White)
  $blend = New-Object System.Drawing.Drawing2D.ColorBlend 3
  $blend.Colors = @((& $C '#9945ff'), (& $C '#5497d5'), (& $C '#19fb9b')); $blend.Positions = @(0.0, 0.5, 1.0)
  $b.InterpolationColors = $blend; $b
}

# top gradient line
$g.FillRectangle((SolBrush 0 $W), 0, 0, $W, 8)

$fam = 'Segoe UI Black'
$white = New-Object System.Drawing.SolidBrush (& $C '#f2f2f3')
$muted = New-Object System.Drawing.SolidBrush (& $C '#8e8aa6')
$fmt = [System.Drawing.StringFormat]::GenericTypographic

# logo
$logo = New-Object System.Drawing.Font $fam, 30, ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
$g.DrawString('CHECK YOUR', $logo, $white, 72, 64, $fmt)
# GenericTypographic drops trailing spaces from the measure, so add the gap by hand
$pw = $g.MeasureString('CHECK YOUR', $logo, 1000, $fmt).Width + 9
$vw = $g.MeasureString('REAL BAGS', $logo, 1000, $fmt).Width
$g.DrawString('REAL BAGS', $logo, (SolBrush (72 + $pw) $vw), 72 + $pw, 64, $fmt)

# headline
$big = New-Object System.Drawing.Font $fam, 92, ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
$g.DrawString('What are your bags', $big, $white, 64, 168, $fmt)
$rw = $g.MeasureString('really worth', $big, 2000, $fmt).Width
$g.DrawString('really worth', $big, (SolBrush 64 $rw), 64, 278, $fmt)
$g.DrawString('?', $big, $white, 64 + $rw, 278, $fmt)

# sub line
$sub = New-Object System.Drawing.Font 'Segoe UI Semibold', 30, ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
$g.DrawString('Paste a Solana wallet: paper value vs a live sell quote for every token.', $sub, $muted, 70, 428, $fmt)

# footer
$small = New-Object System.Drawing.Font 'Segoe UI Semibold', 24, ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
$g.DrawString('check-your-real-bags.netlify.app', $small, $white, 72, 548, $fmt)
# keep this file ASCII (PowerShell 5.1 reads scripts as ANSI): the dot is built from its code
$t = 'data: Coingecko API  ' + [char]0xB7 + '  quotes: Jupiter'
$tw = $g.MeasureString($t, $small, 2000, $fmt).Width
$g.DrawString($t, $small, $muted, $W - 72 - $tw, 548, $fmt)

$out = Join-Path (Get-Location) 'public\og.png'
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"saved $out"
