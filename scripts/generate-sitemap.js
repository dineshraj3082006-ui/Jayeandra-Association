const fs = require('fs');
const path = require('path');

// Reads optional REACT_APP_SITE_URL from environment or root .env (without printing secrets)
function resolveSiteUrl() {
  let raw = (process.env.REACT_APP_SITE_URL || '').trim();
  if (!raw) {
    const envPath = path.resolve(__dirname, '../.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      const match = content.match(/^REACT_APP_SITE_URL\s*=\s*(.+)$/m);
      if (match && match[1]) raw = match[1].trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return raw.replace(/\/+$/, '');
}

const buildDir = path.resolve(__dirname, '../build');
if (fs.existsSync(buildDir)) {
  const siteUrl = resolveSiteUrl();
  const sitemapPath = path.join(buildDir, 'sitemap.xml');

  if (siteUrl && /^https?:\/\//i.test(siteUrl)) {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${siteUrl}/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>\n`;
    fs.writeFileSync(sitemapPath, xml, 'utf8');

    const robotsPath = path.join(buildDir, 'robots.txt');
    if (fs.existsSync(robotsPath)) {
      const existingRobots = fs.readFileSync(robotsPath, 'utf8').trim();
      if (!/^Sitemap:/m.test(existingRobots)) {
        fs.writeFileSync(robotsPath, `${existingRobots}\n\nSitemap: ${siteUrl}/sitemap.xml\n`, 'utf8');
      }
    }
    console.log('[SEO] Generated build/sitemap.xml for configured REACT_APP_SITE_URL.');
  } else {
    if (fs.existsSync(sitemapPath)) fs.unlinkSync(sitemapPath);
    console.log('[SEO] Skipped sitemap.xml generation: REACT_APP_SITE_URL is not configured yet.');
  }
}
