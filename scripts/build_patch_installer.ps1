$ErrorActionPreference = "Stop"

$root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $root

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  COMPILADOR DE PATCH EXECUTÁVEL (.EXE) - PHYSTEMS        " -ForegroundColor Cyan
Write-Host "  (Atualizador leve contendo apenas modificações de código)" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Garante a pasta dist e gera o pacote .phypatch com bump automático de versão
if (-not (Test-Path "dist")) {
    New-Item -ItemType Directory -Path "dist" | Out-Null
}

Write-Host "`n[1/3] Incrementando versão e gerando pacote .phypatch..." -ForegroundColor Yellow
node scripts/create_patch.js $args
if ($LASTEXITCODE -ne 0) {
    Write-Error "Erro ao gerar o pacote .phypatch."
    exit $LASTEXITCODE
}

# 2. Localizar Inno Setup Compiler (ISCC)
Write-Host "`n[2/3] Localizando compilador Inno Setup 6..." -ForegroundColor Yellow
$isccPaths = @(
    "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
    "C:\Program Files\Inno Setup 6\ISCC.exe"
)

$iscc = $null
foreach ($path in $isccPaths) {
    if (Test-Path $path) {
        $iscc = $path
        break
    }
}

if (-not $iscc) {
    Write-Error "Inno Setup 6 não foi encontrado em $isccPaths. O pacote .phypatch ainda pode ser gerado via npm run patch:create."
    exit 1
}
Write-Host "Inno Setup encontrado: $iscc" -ForegroundColor Green

# 3. Compilar o Patch Executável
Write-Host "`n[2/2] Compilando patch executável ultra-leve com LZMA2 Ultra..." -ForegroundColor Yellow
$issFile = Join-Path $root "patch_installer.iss"
& $iscc "/Qp" $issFile

if ($LASTEXITCODE -ne 0) {
    Write-Error "Erro ao compilar o patch Inno Setup (Código: $LASTEXITCODE)."
    exit $LASTEXITCODE
}

$patchExe = Get-ChildItem -Path (Join-Path $root "dist") -Filter "Patch_PDV_Simples_Phystems*.exe" | Sort-Object LastWriteTime -Descending | Select-Object -First 1

if ($patchExe) {
    $sizeMB = [math]::Round($patchExe.Length / 1MB, 2)
    Write-Host "`n==========================================================" -ForegroundColor Green
    Write-Host "  PATCH EXECUTÁVEL (.EXE) GERADO COM SUCESSO!             " -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "Arquivo: $($patchExe.FullName)" -ForegroundColor White
    Write-Host "Tamanho: $sizeMB MB (Ultra reduzido - Sem binários pesados)" -ForegroundColor White
    Write-Host "Data:    $($patchExe.LastWriteTime)" -ForegroundColor White
    Write-Host "`nBancos de dados (pdv.db), vendas e personalizações não serão alterados." -ForegroundColor Cyan
} else {
    Write-Error "Arquivo de saída do patch não foi encontrado em dist."
    exit 1
}
