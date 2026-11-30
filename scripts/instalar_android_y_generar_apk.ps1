$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Abarrotes IQ - Instalador Android SDK + Generador .APK" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$AndroidRoot = Join-Path $env:LOCALAPPDATA "Android"
New-Item -ItemType Directory -Force -Path $AndroidRoot | Out-Null

# 1. Buscar o descargar OpenJDK 21 portable (sin pedir permisos de Administrador)
function Find-Jdk21 {
    $candidates = @(
        (Join-Path $AndroidRoot "jdk-21\jdk-21*"),
        "C:\Program Files\Microsoft\jdk-21*",
        "C:\Program Files\Eclipse Adoptium\jdk-21*",
        "C:\Program Files\Java\jdk-21*",
        "C:\Program Files\Android\Android Studio\jbr"
    )
    foreach ($pattern in $candidates) {
        $found = Get-Item $pattern -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
        if ($found -and (Test-Path (Join-Path $found.FullName "bin\java.exe"))) {
            return $found.FullName
        }
    }
    return $null
}

$JdkHome = Find-Jdk21
if (-not $JdkHome) {
    Write-Host "`n[1/4] Descargando Microsoft OpenJDK 21 portable..." -ForegroundColor Yellow
    $JdkZip = Join-Path $env:TEMP "ms-jdk-21.zip"
    $JdkDest = Join-Path $AndroidRoot "jdk-21"
    curl.exe -fSL "https://aka.ms/download-jdk/microsoft-jdk-21-windows-x64.zip" -o $JdkZip
    New-Item -ItemType Directory -Force -Path $JdkDest | Out-Null
    Expand-Archive -Path $JdkZip -DestinationPath $JdkDest -Force
    Remove-Item $JdkZip -Force -ErrorAction SilentlyContinue
    $JdkHome = Find-Jdk21
    if (-not $JdkHome) {
        throw "No se pudo extraer OpenJDK 21."
    }
} else {
    Write-Host "`n[1/4] OpenJDK 21 listo en: $JdkHome" -ForegroundColor Green
}

$env:JAVA_HOME = $JdkHome
$env:Path = "$JdkHome\bin;$env:Path"

# 2. Buscar o descargar Android Command-Line Tools ligeros
$AndroidSdk = Join-Path $AndroidRoot "Sdk"
$SdkManager = Join-Path $AndroidSdk "cmdline-tools\latest\bin\sdkmanager.bat"

if (-not (Test-Path $SdkManager)) {
    Write-Host "`n[2/4] Descargando herramientas ligeras de Android SDK (~140 MB)..." -ForegroundColor Yellow
    $ZipPath = Join-Path $env:TEMP "android-cmdline-tools.zip"
    $ExtractTmp = Join-Path $env:TEMP "android-cmdline-extract"
    $CmdLatestDir = Join-Path $AndroidSdk "cmdline-tools\latest"

    curl.exe -fSL "https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip" -o $ZipPath
    if (Test-Path $ExtractTmp) { Remove-Item $ExtractTmp -Recurse -Force }
    Expand-Archive -Path $ZipPath -DestinationPath $ExtractTmp -Force

    New-Item -ItemType Directory -Force -Path (Join-Path $AndroidSdk "cmdline-tools") | Out-Null
    if (Test-Path $CmdLatestDir) { Remove-Item $CmdLatestDir -Recurse -Force }
    Move-Item -Path (Join-Path $ExtractTmp "cmdline-tools") -Destination $CmdLatestDir
    Remove-Item $ZipPath -Force -ErrorAction SilentlyContinue
    Remove-Item $ExtractTmp -Recurse -Force -ErrorAction SilentlyContinue
} else {
    Write-Host "`n[2/4] Android Command-Line Tools listo en: $AndroidSdk" -ForegroundColor Green
}

$env:ANDROID_HOME = $AndroidSdk
$env:ANDROID_SDK_ROOT = $AndroidSdk

if (-not (Test-Path (Join-Path $AndroidSdk "platforms\android-36"))) {
    Write-Host "      Instalando Android SDK 36 y Build-Tools 36.0.0..." -ForegroundColor Yellow
    $yesInput = ("y`n" * 25)
    $yesInput | & $SdkManager --sdk_root="$AndroidSdk" --licenses | Out-Null
    $yesInput | & $SdkManager --sdk_root="$AndroidSdk" "platform-tools" "platforms;android-36" "build-tools;36.0.0"
}

$EscapedSdk = $AndroidSdk.Replace("\", "\\").Replace(":", "\:")
Set-Content -Path (Join-Path $RootDir "android\local.properties") -Value "sdk.dir=$EscapedSdk" -Encoding ASCII

# 3. Sincronizar código actual de Abarrotes IQ hacia Android
Write-Host "`n[3/4] Sincronizando código actual de Abarrotes IQ hacia Android..." -ForegroundColor Yellow
node electron/build_web.cjs
node node_modules/@capacitor/cli/bin/capacitor copy android

# 4. Compilar aplicación nativa Android (.APK)
Write-Host "`n[4/4] Compilando aplicación nativa Abarrotes-IQ.apk..." -ForegroundColor Yellow
Push-Location (Join-Path $RootDir "android")
try {
    .\gradlew.bat assembleDebug
} finally {
    Pop-Location
}

$GeneratedApk = Join-Path $RootDir "android\app\build\outputs\apk\debug\app-debug.apk"
$OutApkDir = Join-Path $RootDir "release-apk"
New-Item -ItemType Directory -Force -Path $OutApkDir | Out-Null
$FinalApk = Join-Path $OutApkDir "Abarrotes-IQ.apk"
Copy-Item -Path $GeneratedApk -Destination $FinalApk -Force

Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host "  APLICACION NATIVA ANDROID (.APK) LISTA!" -ForegroundColor Green
Write-Host "  Instala este archivo en tu celular o tablet Android:" -ForegroundColor White
Write-Host "  -> $FinalApk" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Green
