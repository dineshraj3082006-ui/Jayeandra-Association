const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const buildDir = path.resolve(__dirname, '../build');
const swPath = path.join(buildDir, 'sw.js');
const manifestPath = path.join(buildDir, 'asset-manifest.json');

if (!fs.existsSync(buildDir) || !fs.existsSync(swPath)) {
  console.log('[PWA] Skipped service worker stamping: build/sw.js not found.');
  process.exit(0);
}

const staticShellUrls = new Set([
  '/offline.html',
  '/manifest.json',
  '/favicon.ico',
  '/logo.png',
  '/images/sjsv.jpeg',
  '/icons/favicon-16x16.png',
  '/icons/favicon-32x32.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
]);

if (fs.existsSync(manifestPath)) {
  try {
    const assetManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const entrypoints = Array.isArray(assetManifest.entrypoints) ? assetManifest.entrypoints : [];
    const files = Object.values(assetManifest.files || {});
    for (const rel of [...entrypoints, ...files]) {
      if (typeof rel !== 'string') continue;
      const clean = rel.startsWith('/') ? rel : `/${rel}`;
      if (clean.startsWith('/static/') && (clean.endsWith('.js') || clean.endsWith('.css'))) {
        staticShellUrls.add(clean);
      }
    }
  } catch (err) {
    console.warn('[PWA] Could not parse build/asset-manifest.json:', err.message);
  }
}

const precacheList = Array.from(staticShellUrls).sort();
const hash = crypto
  .createHash('sha256')
  .update(precacheList.join('\n'))
  .digest('hex')
  .slice(0, 12);
const cacheVersion = `jayeandra-shell-${hash}`;

let swSource = fs.readFileSync(swPath, 'utf8');
swSource = swSource
  .replace("'__BUILD_CACHE_VERSION__'", JSON.stringify(cacheVersion))
  .replace("'__PRECACHE_URLS__'", JSON.stringify(precacheList));

fs.writeFileSync(swPath, swSource, 'utf8');
console.log(`[PWA] Stamped build/sw.js (${cacheVersion}, ${precacheList.length} safe static assets).`);
