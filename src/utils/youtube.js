const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

/**
 * Validates and extracts a YouTube video ID and thumbnail from an input URL.
 * Rejects non-YouTube domains and unsafe protocols (javascript:, data:, etc.).
 */
export function parseSafeYouTubeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1000) return null;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  let videoId = '';
  const pathParts = parsed.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    videoId = pathParts[0] || '';
  } else if (parsed.pathname === '/watch' || parsed.pathname === '/watch/') {
    videoId = parsed.searchParams.get('v') || '';
  } else if (pathParts.length >= 2 && ['shorts', 'live', 'embed', 'v'].includes(pathParts[0])) {
    videoId = pathParts[1] || '';
  }

  if (!YOUTUBE_ID_REGEX.test(videoId)) {
    return null;
  }

  const startParam = parsed.searchParams.get('t') || parsed.searchParams.get('start');
  const cleanCanonicalUrl = startParam && /^\d+[smh]?$/i.test(startParam)
    ? `https://www.youtube.com/watch?v=${videoId}&t=${encodeURIComponent(startParam)}`
    : `https://www.youtube.com/watch?v=${videoId}`;

  return {
    videoId,
    url: cleanCanonicalUrl,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}

/**
 * Resolves the safe YouTube redirect link (if any) and display thumbnail for an event/memory.
 * Automatically recovers older posts where a YouTube link was pasted into imageUrl.
 */
export function resolveEventMedia(ev) {
  const fromVideo = parseSafeYouTubeUrl(ev?.videoUrl || ev?.video_url);
  const rawImg = String(ev?.imageUrl || ev?.image_url || '').trim();
  const fromImg = parseSafeYouTubeUrl(rawImg);
  const video = fromVideo || fromImg || null;
  const displayImageUrl = fromImg
    ? fromImg.thumbnailUrl
    : (rawImg || video?.thumbnailUrl || '');

  return { video, displayImageUrl };
}
