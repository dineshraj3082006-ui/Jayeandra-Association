const fs = require('fs');
const path = require('path');

const DEFAULT_SITE_URL = 'https://jayeandra-association.vercel.app';

// Reads configured site URL from REACT_APP_SITE_URL, VERCEL_PROJECT_PRODUCTION_URL, or root .env
function resolveSiteUrl() {
  let raw = (process.env.REACT_APP_SITE_URL || '').trim();
  if (!raw && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    raw = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`;
  }
  if (!raw) {
    const envPath = path.resolve(__dirname, '../.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      const match = content.match(/^REACT_APP_SITE_URL\s*=\s*(.+)$/m);
      if (match && match[1]) raw = match[1].trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return (raw || DEFAULT_SITE_URL).replace(/\/+$/, '');
}

const PUBLIC_ROUTES = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/events', changefreq: 'weekly', priority: '0.9' },
  { path: '/memories', changefreq: 'weekly', priority: '0.8' },
  { path: '/members', changefreq: 'weekly', priority: '0.8' },
];

const buildDir = path.resolve(__dirname, '../build');
if (fs.existsSync(buildDir)) {
  const siteUrl = resolveSiteUrl();
  const sitemapPath = path.join(buildDir, 'sitemap.xml');

  if (siteUrl && /^https?:\/\//i.test(siteUrl)) {
    const urlEntries = PUBLIC_ROUTES.map(
      (r) => `  <url>\n    <loc>${siteUrl}${r.path}</loc>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`
    ).join('\n');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlEntries}\n</urlset>\n`;
    fs.writeFileSync(sitemapPath, xml, 'utf8');

    const robotsPath = path.join(buildDir, 'robots.txt');
    if (fs.existsSync(robotsPath)) {
      const existingRobots = fs
        .readFileSync(robotsPath, 'utf8')
        .replace(/^Sitemap:.*$/gim, '')
        .trim();
      fs.writeFileSync(robotsPath, `${existingRobots}\n\nSitemap: ${siteUrl}/sitemap.xml\n`, 'utf8');
    }
    console.log(`[SEO] Generated build/sitemap.xml (${PUBLIC_ROUTES.length} routes) for ${siteUrl}.`);
  }
}
