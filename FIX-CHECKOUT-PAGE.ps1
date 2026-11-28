$ErrorActionPreference = 'Stop'
$file = Join-Path (Get-Location) 'checkout-page.tsx'
if (-not (Test-Path $file)) {
  throw 'checkout-page.tsx tidak ditemukan. Jalankan script dari folder root kingdom-order.'
}
$content = [System.IO.File]::ReadAllText($file)
$old = @'
  const product = catalogProducts.find((p) => p.slug === params.slug);
  const selectedProduct = product;
'@
$new = @'
  const product = catalogProducts.find((p) => p.slug === params.slug);
'@
if (-not $content.Contains($old)) {
  throw 'Pola deklarasi product tidak ditemukan atau file sudah pernah diperbaiki. Tidak ada perubahan dilakukan.'
}
$content = $content.Replace($old, $new)
$guard = @'
  if (!product || !product.checkoutType) return <main className="commerce-page"><div className="commerce-shell"><h1>Checkout tidak tersedia</h1><Link href="/">Kembali</Link></div></main>;
'@
if (-not $content.Contains($guard)) {
  throw 'Baris pemeriksaan product tidak ditemukan. Tidak ada perubahan dilakukan.'
}
$content = $content.Replace($guard, $guard + "  const selectedProduct = product;`r`n")
[System.IO.File]::WriteAllText($file, $content, [System.Text.UTF8Encoding]::new($false))
Write-Host 'Berhasil: selectedProduct sekarang dideklarasikan setelah pemeriksaan product.' -ForegroundColor Green
Write-Host 'Selanjutnya jalankan: npm.cmd run build'
