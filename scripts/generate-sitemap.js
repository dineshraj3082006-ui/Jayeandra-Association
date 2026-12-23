const fs = require('fs');
const path = require('path');

const DEFAULT_SITE_URL = 'https://jayeandra-association.vercel.app';
const SCHOOL_FULL =
  'Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School';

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
  {
    path: '/events',
    changefreq: 'weekly',
    priority: '0.9',
    title: `Events & Team Registration | Jayeandra Alumni Association`,
    description: `Explore upcoming alumni meets and register batch teams at Jayeandra Alumni Association (Jayendra Association) — ${SCHOOL_FULL}, Villupuram.`,
    heading: 'Events & Alumni Team Registration — Jayeandra Alumni Association',
    body: `View upcoming reunions, cricket and campus tournaments, and register your alumni team at ${SCHOOL_FULL}, Villupuram.`,
  },
  {
    path: '/memories',
    changefreq: 'weekly',
    priority: '0.8',
    title: `Alumni Meet Memories & Videos | Jayeandra Alumni Association`,
    description: `Watch Amantriya alumni meet videos and browse campus memories from Jayeandra Alumni Association (Jayeandra Alumini), ${SCHOOL_FULL}, Villupuram.`,
    heading: 'Alumni Meet Memories & Videos — Jayeandra Alumni Association',
    body: `Relive alumni meet highlights, campus photos, and YouTube memory videos of ${SCHOOL_FULL}, Villupuram.`,
  },
  {
    path: '/members',
    changefreq: 'weekly',
    priority: '0.8',
    title: `Alumni Directory | Jayeandra Alumni Association`,
    description: `Public alumni directory for Jayeandra Alumni Association (Jayendra Association / Jayeandra Alumini) of ${SCHOOL_FULL}, Villupuram.`,
    heading: 'Public Alumni Directory — Jayeandra Alumni Association',
    body: `Connect with enrolled graduates and batchmates of ${SCHOOL_FULL}, Villupuram.`,
  },
];

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildRouteHtml(baseHtml, siteUrl, route) {
  const canonicalUrl = `${siteUrl}${route.path}`;
  const titleEsc = escapeHtml(route.title);
  const descEsc = escapeHtml(route.description);

  return baseHtml
    .replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${titleEsc}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      () => `<meta name="description" content="${descEsc}"/>`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      () => `<meta property="og:title" content="${titleEsc}"/>`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      () => `<meta property="og:description" content="${descEsc}"/>`
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      () => `<meta property="og:url" content="${escapeHtml(canonicalUrl)}"/>`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      () => `<meta name="twitter:title" content="${titleEsc}"/>`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
      () => `<meta name="twitter:description" content="${descEsc}"/>`
    )
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      () => `<link rel="canonical" href="${escapeHtml(canonicalUrl)}"/>`
    )
    .replace(
      /<noscript>[\s\S]*?<\/noscript>/i,
      () =>
        `<noscript><main><h1>${escapeHtml(route.heading)}</h1><p>${escapeHtml(
          route.body
        )}</p><nav><a href="/">Home</a> | <a href="/members">Alumni Directory</a> | <a href="/events">Events</a> | <a href="/memories">Memories</a></nav></main></noscript>`
    );
}

const buildDir = path.resolve(__dirname, '../build');
if (fs.existsSync(buildDir)) {
  const siteUrl = resolveSiteUrl();
  const sitemapPath = path.join(buildDir, 'sitemap.xml');

  if (siteUrl && /^https?:\/\//i.test(siteUrl)) {
    const urlEntries = PUBLIC_ROUTES.map(
      (r) =>
        `  <url>\n    <loc>${siteUrl}${r.path}</loc>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`
    ).join('\n');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlEntries}\n</urlset>\n`;
    fs.writeFileSync(sitemapPath, xml, 'utf8');

    const baseHtmlPath = path.join(buildDir, 'index.html');
    if (fs.existsSync(baseHtmlPath)) {
      const baseHtml = fs.readFileSync(baseHtmlPath, 'utf8');
      for (const route of PUBLIC_ROUTES) {
        if (route.path === '/') continue;
        const cleanSeg = route.path.replace(/^\/+|\/+$/g, '');
        const routeDir = path.join(buildDir, cleanSeg);
        fs.mkdirSync(routeDir, { recursive: true });
        fs.writeFileSync(
          path.join(routeDir, 'index.html'),
          buildRouteHtml(baseHtml, siteUrl, route),
          'utf8'
        );
      }
      console.log('[SEO] Generated route-specific static HTML shells for /events, /memories, /members.');
    }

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
