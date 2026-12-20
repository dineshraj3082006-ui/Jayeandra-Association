/**
 * Smoothly scrolls an in-page section into view below the sticky navbar.
 * Computes exact document coordinates so sticky-header occlusion never occurs
 * regardless of ancestor overflow clipping.
 */
export function scrollToSection(sectionId, behavior = 'smooth') {
  if (typeof document === 'undefined' || !sectionId) return false;
  const target = document.getElementById(sectionId);
  if (!target) return false;

  const nav = document.querySelector('nav.public-navbar, .navbar.sticky-top');
  const navHeight = nav ? Math.round(nav.getBoundingClientRect().height) : 72;
  const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - (navHeight + 14));

  window.scrollTo({ top, behavior });
  return true;
}
