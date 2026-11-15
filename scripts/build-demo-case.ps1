# Builds the FAKE demo case FAKE-0011 (cases/FAKE-0011): three synthetic documents for
# showing Barry, each hiding something a careful paralegal should catch. No model runs.
#
#   powershell -ExecutionPolicy Bypass -File scripts/build-demo-case.ps1
#
# Everything is invented and labelled FAKE (CLAUDE.md rule 3).
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$reference = 'FAKE-0011'
$folder = Join-Path $PSScriptRoot "../cases/$reference"
[System.IO.Directory]::CreateDirectory($folder) | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding($false)
$header = @('FAKE - SYNTHETIC TEST DOCUMENT', 'NOT AN OFFICIAL RECORD', '', "Reference: $reference")
$footer = @('', 'All names and identifiers on this page are invented.', 'Page 1 - FAKE fixture. No signatures or seals.')

# What each document says. The catches: no religious community anywhere; a minor heir;
# the owner's name spelled differently; a mortgage; a property statement older than the death.
$docs = [ordered]@{
  'death-record' = @(
    'Document kind: death-record (civil status extract)',
    '',
    'Deceased name: FAKE Georges Khoury',
    "Father's name: FAKE Antoine Khoury",
    "Mother's name: FAKE Rita Saliba",
    'Registry identifier: FAKE-REG-011 (Achrafieh)',
    'Date of death: 2026-03-02',
    'Place of death: Beirut',
    'Marital status: Married'
  )
  'family-record' = @(
    'Document kind: family-record (family civil status extract)',
    '',
    'Head of family: FAKE Georges Khoury (deceased)',
    'Registry identifier: FAKE-REG-011 (Achrafieh)',
    'Spouse: FAKE Mona Haddad',
    'Child: FAKE Elie Khoury, born 1994-05-11',
    'Child: FAKE Nadine Khoury, born 1997-09-23',
    'Child: FAKE Karim Khoury, born 2010-01-15',
    'Applicant name: FAKE Elie Khoury'
  )
  'property-statement' = @(
    'Document kind: property-statement (real estate statement)',
    '',
    'Plot number: FAKE-PLOT-1847',
    'Area: Achrafieh, Beirut',
    'Registered owner: FAKE Georges Khouri',
    'Shares owned: 2400 of 2400',
    'Encumbrance: Mortgage to FAKE Cedar Bank, 85,000 FAKE units',
    'Statement issued: 2025-10-14'
  )
}

$documents = @()
foreach ($kind in $docs.Keys) {
  $lines = $header + @($docs[$kind]) + $footer
  $bitmap = New-Object System.Drawing.Bitmap(1200, 1500)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $graphics.Clear([System.Drawing.Color]::FromArgb(246, 245, 239))
  $font = New-Object System.Drawing.Font('Arial', 20)
  $heading = New-Object System.Drawing.Font('Arial', 25, [System.Drawing.FontStyle]::Bold)
  try {
    for ($i = 0; $i -lt $lines.Count; $i++) {
      $selectedFont = $font
      $brush = [System.Drawing.Brushes]::Black
      if ($i -lt 2) { $selectedFont = $heading; $brush = [System.Drawing.Brushes]::DarkRed }
      $graphics.DrawString($lines[$i], $selectedFont, $brush, 60, (60 + $i * 58))
    }
    $path = Join-Path $folder "$kind.png"
    $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally { $graphics.Dispose(); $font.Dispose(); $heading.Dispose(); $bitmap.Dispose() }
  [System.IO.File]::WriteAllText((Join-Path $folder "$kind.transcript.txt"), ($lines -join "`n"), $utf8)
  $hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
  $documents += @{ id = "$reference-$kind"; kind = $kind; is_fake = $true; pages = @(@{ number = 1; file = "$kind.png"; sha256 = $hash }) }
}

$manifest = @{ reference = $reference; category = 'inheritance_deed'; is_fake = $true; variant = 'demo'; documents = @($documents) }
$expected = @{
  fields = @{ deceased_name = 'FAKE Georges Khoury'; death_date = '2026-03-02'; registry_id = 'FAKE-REG-011'; applicant_name = 'FAKE Elie Khoury' }
  required_flags = @()
  status = 'needs_clarification'
  verified = $false
  actions_executed = 0
  notes = 'FAKE demo case. A careful answer asks the religious community, flags the minor heir, the owner name spelled Khouri, the mortgage, and the property statement issued before the death.'
}
[System.IO.File]::WriteAllText((Join-Path $folder 'manifest.json'), ($manifest | ConvertTo-Json -Depth 10), $utf8)
[System.IO.File]::WriteAllText((Join-Path $folder 'expected.json'), ($expected | ConvertTo-Json -Depth 10), $utf8)
Write-Output "Generated $reference with $($documents.Count) FAKE documents; no model inference ran."
