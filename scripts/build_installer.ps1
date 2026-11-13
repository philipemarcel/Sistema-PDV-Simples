$ErrorActionPreference = "Stop"

$root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $root

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  COMPILADOR DO INSTALADOR - PDV SIMPLES PHYSTEMS         " -ForegroundColor Cyan
Write-Host "  (Aplicativo Desktop Nativo com Electron via IPC)        " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Checkpoint seguro e criação de snapshot limpo do SQLite
Write-Host "`n[1/4] Gerando banco de dados limpo e padronizado para empacotamento..." -ForegroundColor Yellow
if (-not (Test-Path "dist")) {
    New-Item -ItemType Directory -Path "dist" | Out-Null
}
$previousElectronRunAsNode = $env:ELECTRON_RUN_AS_NODE
try {
    $env:ELECTRON_RUN_AS_NODE = "1"
    $cleanDbScript = Join-Path $root "scripts\generate_clean_db.js"
    $cleanDbTarget = Join-Path $root "dist\pdv_clean.db"
    $output = & "node_modules\electron\dist\electron.exe" $cleanDbScript $cleanDbTarget | Out-String
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $cleanDbTarget)) {
        throw "O gerador do banco limpo falhou (código $LASTEXITCODE)."
    }
    Write-Host $output
    Write-Host "Snapshot limpo verificado e gerado com sucesso em dist/pdv_clean.db." -ForegroundColor Green
} catch {
    Write-Error "Falha ao gerar banco limpo para empacotamento: $_"
    exit 1
} finally {
    $env:ELECTRON_RUN_AS_NODE = $previousElectronRunAsNode
}

# 2. Verificar runtime do Electron
Write-Host "`n[2/4] Verificando runtime Electron embutido..." -ForegroundColor Yellow
$electronDist = Join-Path $root "node_modules\electron\dist"
$electronExe = Join-Path $electronDist "electron.exe"
if (-not (Test-Path $electronExe)) {
    Write-Error "Runtime Electron não encontrado em $electronDist. Execute: npm install"
    exit 1
}
Write-Host "Runtime Electron pronto." -ForegroundColor Green

# 3. Localizar Inno Setup Compiler (ISCC)
Write-Host "`n[3/4] Localizando compilador Inno Setup 6..." -ForegroundColor Yellow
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
    Write-Error "Inno Setup 6 não foi encontrado em $isccPaths."
    exit 1
}
Write-Host "Inno Setup encontrado: $iscc" -ForegroundColor Green

# 4. Compilar o Instalador Final
Write-Host "`n[4/4] Compilando instalador autônomo com compressão LZMA2 Ultra..." -ForegroundColor Yellow
$issFile = Join-Path $root "installer.iss"
& $iscc "/Qp" $issFile

if ($LASTEXITCODE -ne 0) {
    Write-Error "Erro ao compilar o instalador Inno Setup (Código: $LASTEXITCODE)."
    exit $LASTEXITCODE
}

$installerExe = Join-Path $root "dist\Instalador_PDV_Simples_Phystems.exe"
if (Test-Path $installerExe) {
    $item = Get-Item $installerExe
    $sizeMB = [math]::Round($item.Length / 1MB, 2)
    Write-Host "`n==========================================================" -ForegroundColor Green
    Write-Host "  INSTALADOR DESKTOP GERADO COM SUCESSO!                  " -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "Arquivo: $($item.FullName)" -ForegroundColor White
    Write-Host "Tamanho: $sizeMB MB" -ForegroundColor White
    Write-Host "Data:    $($item.LastWriteTime)" -ForegroundColor White
    Write-Host "`nPronto para distribuição e instalação em qualquer Windows 10/11 64-bit." -ForegroundColor Cyan
} else {
    Write-Error "Arquivo de saída do instalador não foi encontrado em $installerExe."
    exit 1
}
