const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');

// 1. Asegurar que dist/ tenga la última versión compilada (JS + CSS + Tailwind Offline)
require('./build_web.cjs');

// 2. Preparar carpeta de salida release-win/Abarrotes IQ y librerías nativas Win32/WebView2
const outAppDir = path.join(rootDir, 'release-win', 'Abarrotes IQ');
fs.mkdirSync(outAppDir, { recursive: true });

const nativeLibDir = path.join(rootDir, 'native-win', 'lib');
const coreDll = path.join(nativeLibDir, 'Microsoft.Web.WebView2.Core.dll');
const winformsDll = path.join(nativeLibDir, 'Microsoft.Web.WebView2.WinForms.dll');
const loaderDll = path.join(nativeLibDir, 'WebView2Loader.dll');

const exePath = path.join(outAppDir, 'Abarrotes IQ.exe');
const iconPath = path.join(__dirname, 'icon.ico');
const csSource = path.join(rootDir, 'native-win', 'AbarrotesIQApp.cs');
const cscPath = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';

console.log('📦 Compilando ventana nativa de escritorio Windows (Abarrotes IQ.exe)...');
execFileSync(
  cscPath,
  [
    '/nologo',
    '/optimize+',
    '/platform:x64',
    '/target:winexe',
    `/out:${exePath}`,
    `/win32icon:${iconPath}`,
    '/r:System.dll',
    '/r:System.Drawing.dll',
    '/r:System.Windows.Forms.dll',
    `/r:${coreDll}`,
    `/r:${winformsDll}`,
    csSource
  ],
  { cwd: rootDir, stdio: 'inherit' }
);

// 3. Copiar DLLs nativas de ventana, archivos offline dist/ e icono junto al ejecutable
fs.copyFileSync(coreDll, path.join(outAppDir, 'Microsoft.Web.WebView2.Core.dll'));
fs.copyFileSync(winformsDll, path.join(outAppDir, 'Microsoft.Web.WebView2.WinForms.dll'));
fs.copyFileSync(loaderDll, path.join(outAppDir, 'WebView2Loader.dll'));

const bundledDist = path.join(outAppDir, 'dist');
fs.rmSync(bundledDist, { recursive: true, force: true });
fs.cpSync(path.join(rootDir, 'dist'), bundledDist, { recursive: true });
fs.copyFileSync(iconPath, path.join(outAppDir, 'icon.ico'));

// 4. Script opcional de 1 clic para crear acceso directo en el Escritorio de Windows
const shortcutCmd = `@echo off
chcp 65001 >nul
set "APP_DIR=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $desk = [Environment]::GetFolderPath('Desktop'); $s = $ws.CreateShortcut((Join-Path $desk 'Abarrotes IQ.lnk')); $s.TargetPath = Join-Path '%APP_DIR%' 'Abarrotes IQ.exe'; $s.WorkingDirectory = '%APP_DIR%'; $s.IconLocation = Join-Path '%APP_DIR%' 'icon.ico'; $s.Description = 'Aplicación de Escritorio Abarrotes IQ'; $s.Save()"
echo Acceso directo "Abarrotes IQ" creado en tu Escritorio.
pause
`;
fs.writeFileSync(
  path.join(outAppDir, 'Crear Acceso Directo en Escritorio.cmd'),
  shortcutCmd,
  'utf-8'
);

console.log('✅ Aplicación de Escritorio Nativa Windows lista en:', exePath);
