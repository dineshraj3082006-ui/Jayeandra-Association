/**
 * Centralized canonical & SEO configuration.
 * Set REACT_APP_SITE_URL in production environment variables (e.g. https://your-domain.com).
 */
export function getConfiguredSiteUrl() {
  return (process.env.REACT_APP_SITE_URL || '').trim().replace(/\/+$/, '');
}

export function getCanonicalUrl(pathname = '/') {
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const configured = getConfiguredSiteUrl();
  if (configured) {
    return `${configured}${cleanPath}`;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${cleanPath}`;
  }
  return '';
}
