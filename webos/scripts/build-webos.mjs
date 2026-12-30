/**
 * LG webOS-safe bundler (classic IIFE, no ES modules, no crossorigin attributes)
 * Works on file:// origin across all LG webOS versions (webOS 4.x - 25.x).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webosDir = path.resolve(__dirname, '..');
const distDir = path.join(webosDir, 'dist');
const publicDir = path.join(webosDir, 'public');

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

// 1. Copy public assets (appinfo.json, icons, logo)
for (const file of fs.readdirSync(publicDir)) {
  fs.copyFileSync(path.join(publicDir, file), path.join(distDir, file));
}

// 2. Bundle JS + CSS into classic IIFE (no type="module", compatible down to webOS 4 / Chrome 53)
await esbuild.build({
  entryPoints: [path.join(webosDir, 'src', 'main.js')],
  bundle: true,
  format: 'iife',
  target: ['chrome53'],
  minify: true,
  outfile: path.join(distDir, 'app.js'),
  loader: {
    '.css': 'css'
  }
});

// 3. Emit webOS-compatible index.html (no type="module", no crossorigin)
const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1920, height=1080, initial-scale=1.0, user-scalable=no" />
  <title>OwnTV — LG webOS</title>
  <link rel="icon" type="image/png" href="./icon.png" />
  <link rel="stylesheet" href="./app.css" />
</head>
<body data-accent="olive">
  <div id="app">
    <div style="display:flex;align-items:center;justify-content:center;height:100vh;color:#a3e635;font-family:sans-serif;font-size:28px;">
      Loading OwnTV...
    </div>
  </div>
  <script>
    window.addEventListener('error', function (e) {
      var el = document.getElementById('app');
      if (el) {
        el.innerHTML = '<div style="padding:48px;color:#fca5a5;font-family:monospace;font-size:22px;background:#0a0d0b;height:100vh;">' +
          '<h2 style="color:#a3e635;margin-bottom:16px;">OwnTV Startup Error</h2>' +
          '<pre style="white-space:pre-wrap;">' + (e.message || 'Unknown error') + '\\n' + (e.filename || '') + ':' + (e.lineno || '') + '</pre></div>';
      }
    });
  </script>
  <script src="./app.js" defer></script>
</body>
</html>
`;

fs.writeFileSync(path.join(distDir, 'index.html'), html);
console.log('Built classic webOS bundle in dist/ (index.html, app.js, app.css)');
