/**
 * Generates LG webOS Homebrew Channel repository metadata:
 *  - homebrew-repo/apps.json
 *  - homebrew-repo/repo.json
 *  - homebrew-repo/tv.own.owntv.manifest.json
 *  - homebrew-repo/icon.png
 *
 * Usage:
 *   node scripts/update-homebrew-repo.mjs [--owner Oxygen1616] [--repo OwnTV] [--tag webos-v1.0.0]
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webosDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webosDir, '..');
const outDir = path.join(webosDir, 'out');
const hbDir = path.join(repoRoot, 'homebrew-repo');

const args = process.argv.slice(2);
function getArg(name, fallback) {
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

const appInfo = JSON.parse(fs.readFileSync(path.join(webosDir, 'public', 'appinfo.json'), 'utf8'));
const owner = getArg('owner', process.env.GITHUB_REPOSITORY_OWNER || 'Oxygen1616');
const repoName = getArg('repo', (process.env.GITHUB_REPOSITORY || '').split('/')[1] || 'OwnTV');
const tag = getArg('tag', `webos-v${appInfo.version}`);

const ipkFilename = `${appInfo.id}_${appInfo.version}_all.ipk`;
const ipkPath = path.join(outDir, ipkFilename);

if (!fs.existsSync(ipkPath)) {
  console.error(`Error: IPK not found at ${ipkPath}. Run "npm run package" first.`);
  process.exit(1);
}

const ipkBuf = fs.readFileSync(ipkPath);
const sha256 = crypto.createHash('sha256').update(ipkBuf).digest('hex');
const ipkSize = ipkBuf.length;

fs.mkdirSync(hbDir, { recursive: true });
fs.copyFileSync(path.join(webosDir, 'public', 'icon-hd.png'), path.join(hbDir, 'icon.png'));

const rawBase = `https://raw.githubusercontent.com/${owner}/${repoName}/main/homebrew-repo`;
const releaseBase = `https://github.com/${owner}/${repoName}/releases/download/${tag}`;

const iconUri = `${rawBase}/icon.png`;
const manifestUrl = `${rawBase}/${appInfo.id}.manifest.json`;
const ipkUrl = `${releaseBase}/${ipkFilename}`;

const manifest = {
  id: appInfo.id,
  version: appInfo.version,
  type: appInfo.type || 'web',
  title: appInfo.title || 'OwnTV',
  appDescription: 'Your own IPTV player for LG webOS — bring your own M3U playlists, Xtream Codes accounts, and XMLTV EPG.',
  iconUri,
  sourceUrl: `https://github.com/${owner}/${repoName}`,
  rootRequired: false,
  ipkUrl,
  ipkHash: {
    sha256
  },
  ipkSize
};

const repoIndex = {
  packages: [
    {
      id: appInfo.id,
      title: appInfo.title || 'OwnTV',
      iconUri,
      manifestUrl,
      manifest,
      pool: 'main',
      shortDescription: 'Modern IPTV player for LG webOS (M3U, Xtream Codes & XMLTV EPG)'
    }
  ]
};

fs.writeFileSync(path.join(hbDir, `${appInfo.id}.manifest.json`), JSON.stringify(manifest, null, 2) + '\n');
fs.writeFileSync(path.join(hbDir, 'apps.json'), JSON.stringify(repoIndex, null, 2) + '\n');
fs.writeFileSync(path.join(hbDir, 'repo.json'), JSON.stringify(repoIndex, null, 2) + '\n');

console.log('Updated Homebrew Channel repository files:');
console.log(`  IPK:      ${ipkFilename} (${ipkSize} bytes)`);
console.log(`  SHA-256:  ${sha256}`);
console.log(`  Repo URL: ${rawBase}/apps.json`);
console.log(`  IPK URL:  ${ipkUrl}`);
