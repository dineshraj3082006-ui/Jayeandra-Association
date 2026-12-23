import { useEffect } from 'react';
import { getCanonicalUrl } from '../config/siteConfig';

/**
 * Sets document title, meta description, canonical link, robots directive,
 * and optional schema.org JSON-LD per route.
 */
export default function PageMeta({
  title,
  description,
  keywords,
  canonicalPath = '/',
  noindex = false,
  jsonLd = null,
}) {
  useEffect(() => {
    if (title) {
      document.title = title;
    }

    const upsertMeta = (attrName, attrVal, content) => {
      let el = document.querySelector(`meta[${attrName}="${attrVal}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrVal);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    if (description) {
      upsertMeta('name', 'description', description);
      upsertMeta('property', 'og:description', description);
      upsertMeta('name', 'twitter:description', description);
    }

    if (keywords) {
      upsertMeta('name', 'keywords', keywords);
    }

    if (title) {
      upsertMeta('property', 'og:title', title);
      upsertMeta('name', 'twitter:title', title);
    }

    upsertMeta('property', 'og:site_name', 'Jayeandra Alumni Association');
    upsertMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');

    const existingCanonical = document.querySelector('link[rel="canonical"]');
    if (!noindex && canonicalPath) {
      const href = getCanonicalUrl(canonicalPath);
      if (href) {
        const link = existingCanonical || document.createElement('link');
        link.setAttribute('rel', 'canonical');
        link.setAttribute('href', href);
        if (!existingCanonical) document.head.appendChild(link);
        upsertMeta('property', 'og:url', href);
      }
    } else if (existingCanonical) {
      existingCanonical.remove();
    }

    const scriptId = 'jayeandra-structured-data';
    const existingScript = document.getElementById(scriptId);
    if (jsonLd && !noindex) {
      const scriptEl = existingScript || document.createElement('script');
      scriptEl.id = scriptId;
      scriptEl.type = 'application/ld+json';
      scriptEl.textContent = JSON.stringify(jsonLd);
      if (!existingScript) {
        document.head.appendChild(scriptEl);
      }
    } else if (existingScript) {
      existingScript.remove();
    }
  }, [title, description, keywords, canonicalPath, noindex, jsonLd]);

  return null;
}
