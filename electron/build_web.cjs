const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const assetsDir = path.join(distDir, 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

const esbuildBin = path.join(
  rootDir,
  'node_modules',
  '@esbuild',
  'win32-x64',
  'esbuild.exe'
);

console.log('🔨 Compilando Abarrotes IQ (src/main.tsx -> dist/assets/app.js)...');
execFileSync(
  esbuildBin,
  [
    path.join(rootDir, 'src', 'main.tsx'),
    '--bundle',
    '--format=iife',
    '--jsx=automatic',
    '--minify',
    '--conditions=style',
    '--alias:react-is=./src/utils/reactIsShim.ts',
    `--outfile=${path.join(assetsDir, 'app.js')}`
  ],
  { cwd: rootDir, stdio: 'inherit' }
);

const swSrc = path.join(rootDir, 'public', 'sw.js');
if (fs.existsSync(swSrc)) {
  fs.copyFileSync(swSrc, path.join(distDir, 'sw.js'));
}
const twSrc = path.join(rootDir, 'public', 'tailwind-browser.js');
if (fs.existsSync(twSrc)) {
  fs.copyFileSync(twSrc, path.join(assetsDir, 'tailwind-browser.js'));
}
console.log('✅ Compilación web completada en dist/');
