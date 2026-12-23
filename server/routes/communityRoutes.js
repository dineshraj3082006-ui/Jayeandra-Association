const crypto = require('crypto');
const express = require('express');
const { createClient } = require('@supabase/supabase-js');
const {
  supabase: defaultSupabase,
  supabaseUrl,
  supabaseAnonKey,
  supabaseKey,
} = require('../config/env');
const {
  requireAuth: defaultRequireAuth,
  requireAdmin: defaultRequireAdmin,
} = require('../middleware/auth');

const EVENT_BUCKET = 'event-photos';
const MAX_IMAGE_BYTES = 3.5 * 1024 * 1024;
const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function isMissingTableError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /relation ['"]?(?:public\.)?(?:alumni_events|alumni_chat_messages|alumni_event_registrations)['"]? does not exist/i.test(msg) ||
    /could not find the table/i.test(msg)
  );
}

function isMissingEventColumnError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    /column .*?(category|registration_open|max_team_size|registration_deadline|video_url)/i.test(msg)
  );
}

function isPermissionDeniedError(err) {
  if (!err) return false;
  return (
    String(err.code || '') === '42501' ||
    /permission denied/i.test(String(err.message || ''))
  );
}

function migrationErrorResponse(res, phase4 = false) {
  return res.status(503).json({
    code: 'MIGRATION_REQUIRED',
    error: phase4
      ? 'Events & video/team registration columns are not initialized yet. Apply supabase/migrations/20261220210000_public_directory_and_events_registration.sql and 20261223190000_event_video_url.sql in Supabase SQL Editor.'
      : 'Community tables are not initialized yet. Apply supabase/migrations/20261220140000_events_and_group_chat.sql in Supabase SQL Editor.',
  });
}

function defaultCreateUserClient(authHeader) {
  const cleanKey = supabaseAnonKey || supabaseKey;
  if (!supabaseUrl || !cleanKey || !authHeader) return null;
  return createClient(supabaseUrl, cleanKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: { Authorization: authHeader },
    },
  });
}

function isSafeHttpsUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

function parseSafeYouTubeUrl(rawUrl) {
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

  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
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

function parseImageDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.trim().match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/i);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const base64Body = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Body, 'base64');
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    return { tooLarge: buffer.length > MAX_IMAGE_BYTES, mimeType, buffer: null };
  }
  return {
    tooLarge: false,
    mimeType,
    ext: MIME_TO_EXT[mimeType] || 'jpg',
    buffer,
  };
}

function isValidUuid(id) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || '').trim());
}

function sanitizeEventDate(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const val = String(raw).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return null;
  return val;
}

function getTodayIsoDate(now = new Date()) {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback below
  }
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isPastEventDate(eventDate) {
  const clean = sanitizeEventDate(eventDate);
  if (!clean) return false;
  return clean < getTodayIsoDate();
}

function sanitizeEventCategory(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'event' || val === 'memory') return val;
  return null;
}

function sanitizeTeamSize(raw, fallback = 5) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 50) return null;
  return parsed;
}

function sanitizeEmail(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (!val || val.length > 160) return '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val) ? val : '';
}

function sanitizePhone(raw) {
  const val = String(raw || '').trim();
  const digits = val.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15 || val.length > 25) return '';
  return val;
}

async function attachTeamCounts(db, eventRows) {
  const list = Array.isArray(eventRows) ? eventRows : [];
  if (!list.length || !db) return list;

  const countsMap = new Map();
  try {
    let rpcRows = null;
    let rpcErr = { message: 'rpc unavailable' };
    if (typeof db.rpc === 'function') {
      ({ data: rpcRows, error: rpcErr } = await db.rpc('get_event_registration_counts'));
    }
    if (!rpcErr && Array.isArray(rpcRows)) {
      rpcRows.forEach((r) => {
        if (r?.event_id) countsMap.set(r.event_id, Number(r.team_count || 0));
      });
    } else {
      const { data: regRows, error: regErr } = await db
        .from('alumni_event_registrations')
        .select('event_id');
      if (!regErr && Array.isArray(regRows)) {
        regRows.forEach((r) => {
          if (r?.event_id) countsMap.set(r.event_id, (countsMap.get(r.event_id) || 0) + 1);
        });
      }
    }
  } catch {
    // Graceful when team registration migration has not yet run
  }

  return list.map((row) => {
    const isPast = isPastEventDate(row.event_date);
    const effectiveCategory = (row.category || 'memory') === 'event' && !isPast ? 'event' : 'memory';
    return {
      ...row,
      category: effectiveCategory,
      registration_open: effectiveCategory === 'event' && Boolean(row.registration_open),
      max_team_size: Number(row.max_team_size || 5),
      team_count: countsMap.get(row.id) || 0,
    };
  });
}

function requireActiveCommunityMember(req, res, next) {
  if (!req.auth) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.auth.isAdmin) {
    return next();
  }
  if (!req.auth.member) {
    return res.status(403).json({
      error: 'Active alumni membership is required to access community features.',
    });
  }
  if (req.auth.member.is_active === false) {
    return res.status(403).json({
      error: 'Your membership is currently inactive or pending approval.',
    });
  }
  return next();
}

async function ensureEventBucket(db) {
  if (!db?.storage) {
    throw new Error('Supabase Storage client is unavailable.');
  }
  if (typeof db.storage.getBucket === 'function') {
    const { data, error } = await db.storage.getBucket(EVENT_BUCKET);
    if (data && !error) return;
  }
  if (typeof db.storage.createBucket === 'function') {
    const { error: createErr } = await db.storage.createBucket(EVENT_BUCKET, {
      public: true,
      fileSizeLimit: 4194304,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    });
    if (createErr && !/already exists|row-level security|permission denied/i.test(String(createErr.message || ''))) {
      throw new Error(createErr.message || 'Unable to initialize event photo bucket.');
    }
  }
}

function createCommunityRouter({
  supabase = defaultSupabase,
  requireAuth = defaultRequireAuth,
  requireAdmin = defaultRequireAdmin,
  createUserClient = defaultCreateUserClient,
} = {}) {
  const router = express.Router();

  // Execute a DB operation using service client first, falling back to the verified
  // caller's RLS-enforced authenticated client when service_role table grant (42501) is missing.
  async function runDbWithRlsFallback(req, fn) {
    const result = await fn(supabase);
    if (result?.error && isPermissionDeniedError(result.error)) {
      const authHeader = req.headers?.authorization || '';
      if (authHeader && typeof createUserClient === 'function') {
        const userDb = createUserClient(authHeader);
        if (userDb) {
          return fn(userDb);
        }
      }
    }
    return result;
  }

  // ── GET /api/community/public/events (Public non-PII Events & Memories) ────
  router.get('/public/events', async (_req, res) => {
    try {
      if (!supabase) {
        return res.status(503).json({ error: 'Database configuration is missing on backend.' });
      }
      const { data, error } = await supabase
        .from('alumni_events')
        .select('*')
        .order('is_featured', { ascending: false })
        .order('event_date', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false });

      if (error) {
        if (isMissingTableError(error)) return migrationErrorResponse(res);
        return res.status(500).json({ error: error.message || 'Failed to load events.' });
      }

      const enriched = await attachTeamCounts(supabase, data || []);
      return res.json({ events: enriched });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to load events.' });
    }
  });

  // ── POST /api/community/public/events/:id/register (Public/Member Team Registration)
  router.post('/public/events/:id/register', async (req, res) => {
    try {
      if (!supabase) {
        return res.status(503).json({ error: 'Database configuration is missing on backend.' });
      }
      const eventId = String(req.params.id || '').trim();
      if (!isValidUuid(eventId)) {
        return res.status(400).json({ error: 'Invalid event ID.' });
      }

      const body = req.body || {};
      const teamName = String(body.teamName || body.team_name || '').trim();
      const captainName = String(body.captainName || body.captain_name || '').trim();
      const captainEmail = sanitizeEmail(body.captainEmail || body.captain_email);
      const captainPhone = sanitizePhone(body.captainPhone || body.captain_phone);
      const batch = body.batch ? String(body.batch).trim().slice(0, 40) : '';
      const teamSize = sanitizeTeamSize(body.teamSize ?? body.team_size, 1);
      const memberNames = body.memberNames || body.member_names
        ? String(body.memberNames || body.member_names).trim()
        : '';
      const notes = body.notes ? String(body.notes).trim() : '';

      if (teamName.length < 2 || teamName.length > 100) {
        return res.status(400).json({ error: 'Team name must be between 2 and 100 characters.' });
      }
      if (captainName.length < 2 || captainName.length > 120) {
        return res.status(400).json({ error: 'Team lead / captain name is required (2-120 characters).' });
      }
      if (!captainEmail) {
        return res.status(400).json({ error: 'Please provide a valid captain email address.' });
      }
      if (!captainPhone) {
        return res.status(400).json({ error: 'Please provide a valid captain contact number.' });
      }
      if (!teamSize) {
        return res.status(400).json({ error: 'Team size must be a valid whole number.' });
      }
      if (memberNames.length > 600) {
        return res.status(400).json({ error: 'Team member names cannot exceed 600 characters.' });
      }
      if (notes.length > 400) {
        return res.status(400).json({ error: 'Notes cannot exceed 400 characters.' });
      }

      const { data: ev, error: evErr } = await supabase
        .from('alumni_events')
        .select('*')
        .eq('id', eventId)
        .maybeSingle();

      if (evErr) {
        if (isMissingTableError(evErr)) return migrationErrorResponse(res, true);
        return res.status(500).json({ error: evErr.message || 'Unable to inspect event.' });
      }
      if (!ev) {
        return res.status(404).json({ error: 'Event not found.' });
      }
      if (!ev.registration_open) {
        return res.status(400).json({ error: 'Team registration is closed for this event.' });
      }
      if (isPastEventDate(ev.event_date)) {
        return res.status(400).json({ error: 'This event has already concluded and registration is closed.' });
      }
      if (ev.registration_deadline) {
        const todayStr = getTodayIsoDate();
        if (String(ev.registration_deadline) < todayStr) {
          return res.status(400).json({ error: 'Registration deadline for this event has passed.' });
        }
      }
      const maxSize = Number(ev.max_team_size || 5);
      if (teamSize > maxSize) {
        return res.status(400).json({
          error: `Maximum allowed team size for this event is ${maxSize} member${maxSize === 1 ? '' : 's'}.`,
        });
      }

      const { data: inserted, error: insertErr } = await supabase
        .from('alumni_event_registrations')
        .insert([
          {
            event_id: eventId,
            team_name: teamName,
            captain_name: captainName,
            captain_email: captainEmail,
            captain_phone: captainPhone,
            batch: batch || null,
            team_size: teamSize,
            member_names: memberNames || null,
            notes: notes || null,
          },
        ])
        .select('id, event_id, team_name, captain_name, batch, team_size, created_at')
        .single();

      if (insertErr) {
        if (isMissingTableError(insertErr)) return migrationErrorResponse(res, true);
        if (String(insertErr.code || '') === '23505' || /duplicate key/i.test(String(insertErr.message || ''))) {
          return res.status(409).json({
            error: `A team named "${teamName}" is already registered for this event.`,
          });
        }
        return res.status(500).json({ error: insertErr.message || 'Unable to register team.' });
      }

      return res.status(201).json({ registration: inserted });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to submit team registration.' });
    }
  });

  // ── GET /api/community/events ─────────────────────────────────────────────
  router.get('/events', requireAuth, requireActiveCommunityMember, async (req, res) => {
    try {
      if (!supabase) {
        return res.status(503).json({ error: 'Database configuration is missing on backend.' });
      }
      const { data, error } = await runDbWithRlsFallback(req, (db) =>
        db
          .from('alumni_events')
          .select('*')
          .order('is_featured', { ascending: false })
          .order('event_date', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false })
      );

      if (error) {
        if (isMissingTableError(error)) return migrationErrorResponse(res);
        return res.status(500).json({ error: error.message || 'Failed to load events.' });
      }

      const enriched = await attachTeamCounts(supabase, data || []);
      return res.json({ events: enriched });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to load events.' });
    }
  });

  // ── POST /api/community/events (Admin only) ───────────────────────────────
  router.post('/events', requireAuth, requireAdmin, async (req, res) => {
    try {
      if (!supabase) {
        return res.status(503).json({ error: 'Database configuration is missing on backend.' });
      }

      const body = req.body || {};
      const title = String(body.title || '').trim();
      const description = body.description ? String(body.description).trim() : '';
      const location = body.location ? String(body.location).trim() : '';
      const rawDate = body.eventDate ?? body.event_date;
      const eventDate = sanitizeEventDate(rawDate);
      const isFeatured = Boolean(body.isFeatured ?? body.is_featured);
      const requestedCategory = body.category !== undefined ? sanitizeEventCategory(body.category) : 'memory';
      const category = requestedCategory && !isPastEventDate(eventDate) ? requestedCategory : (requestedCategory ? 'memory' : null);
      const registrationOpen = category === 'event' ? Boolean(body.registrationOpen ?? body.registration_open) : false;
      const maxTeamSize = sanitizeTeamSize(body.maxTeamSize ?? body.max_team_size, 5);
      const rawDeadline = body.registrationDeadline ?? body.registration_deadline;
      const registrationDeadline = category === 'event' ? sanitizeEventDate(rawDeadline) : null;
      const rawVideoUrl = body.videoUrl ?? body.video_url;
      let cleanVideoUrl = null;
      let autoYoutubeThumb = '';

      if (rawVideoUrl !== undefined && rawVideoUrl !== null && String(rawVideoUrl).trim() !== '') {
        const parsedYt = parseSafeYouTubeUrl(String(rawVideoUrl));
        if (!parsedYt) {
          return res.status(400).json({
            error: 'Video link must be a valid YouTube URL (e.g., https://www.youtube.com/watch?v=... or https://youtu.be/...).',
          });
        }
        cleanVideoUrl = parsedYt.url;
        autoYoutubeThumb = parsedYt.thumbnailUrl;
      }

      if (title.length < 2 || title.length > 140) {
        return res.status(400).json({ error: 'Event title must be between 2 and 140 characters.' });
      }
      if (description.length > 600) {
        return res.status(400).json({ error: 'Event description cannot exceed 600 characters.' });
      }
      if (location.length > 120) {
        return res.status(400).json({ error: 'Event location cannot exceed 120 characters.' });
      }
      if (rawDate && !eventDate) {
        return res.status(400).json({ error: 'Event date must be formatted as YYYY-MM-DD.' });
      }
      if (!category) {
        return res.status(400).json({ error: 'Category must be either "event" or "memory".' });
      }
      if (!maxTeamSize) {
        return res.status(400).json({ error: 'Max team size must be between 1 and 50.' });
      }
      if (rawDeadline && !registrationDeadline) {
        return res.status(400).json({ error: 'Registration deadline must be formatted as YYYY-MM-DD.' });
      }

      let finalImageUrl = '';
      let storagePath = null;
      let uploadDb = supabase;

      if (body.imageDataUrl) {
        const parsed = parseImageDataUrl(body.imageDataUrl);
        if (!parsed) {
          return res.status(400).json({
            error: 'Invalid image file. Upload a PNG, JPEG, or WebP photo.',
          });
        }
        if (parsed.tooLarge || !parsed.buffer) {
          return res.status(400).json({
            error: 'Event image is too large. Please upload a photo under 3.5 MB.',
          });
        }

        await ensureEventBucket(uploadDb);
        const fileKey = `events/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${parsed.ext}`;
        let uploadAttempt = await uploadDb.storage
          .from(EVENT_BUCKET)
          .upload(fileKey, parsed.buffer, {
            contentType: parsed.mimeType,
            upsert: false,
          });

        if (uploadAttempt.error && isPermissionDeniedError(uploadAttempt.error)) {
          const authHeader = req.headers?.authorization || '';
          const userDb = authHeader && typeof createUserClient === 'function' ? createUserClient(authHeader) : null;
          if (userDb) {
            uploadDb = userDb;
            uploadAttempt = await uploadDb.storage
              .from(EVENT_BUCKET)
              .upload(fileKey, parsed.buffer, {
                contentType: parsed.mimeType,
                upsert: false,
              });
          }
        }

        if (uploadAttempt.error) {
          return res.status(502).json({
            error: uploadAttempt.error.message || 'Unable to upload photo to storage.',
          });
        }

        const { data: pubData } = uploadDb.storage.from(EVENT_BUCKET).getPublicUrl(fileKey);
        finalImageUrl = pubData?.publicUrl || '';
        storagePath = fileKey;
      } else if (body.imageUrl || body.image_url) {
        const candidateUrl = String(body.imageUrl || body.image_url).trim();
        const ytFromImageField = parseSafeYouTubeUrl(candidateUrl);
        if (ytFromImageField) {
          finalImageUrl = ytFromImageField.thumbnailUrl;
          if (!cleanVideoUrl) {
            cleanVideoUrl = ytFromImageField.url;
          }
        } else {
          if (!isSafeHttpsUrl(candidateUrl)) {
            return res.status(400).json({
              error: 'Photo URL must be a valid https:// image address.',
            });
          }
          finalImageUrl = candidateUrl;
        }
      } else if (autoYoutubeThumb) {
        finalImageUrl = autoYoutubeThumb;
      } else {
        return res.status(400).json({
          error: 'Please upload a photo, provide an HTTPS photo URL, or enter a valid YouTube video URL.',
        });
      }

      if (!finalImageUrl) {
        return res.status(500).json({ error: 'Failed to obtain public image URL.' });
      }

      if (isFeatured) {
        await runDbWithRlsFallback(req, (db) =>
          db
            .from('alumni_events')
            .update({ is_featured: false, updated_at: new Date().toISOString() })
            .eq('is_featured', true)
        );
      }

      const createdByName =
        req.auth.member?.name ||
        req.auth.user?.user_metadata?.display_name ||
        req.auth.user?.user_metadata?.full_name ||
        req.auth.user?.user_metadata?.name ||
        'Administrator';

      const baseRecord = {
        title,
        description: description || null,
        event_date: eventDate,
        location: location || null,
        image_url: finalImageUrl,
        storage_path: storagePath,
        is_featured: isFeatured,
        created_by: req.auth.user?.id || null,
        created_by_name: createdByName,
      };

      const extendedRecord = {
        ...baseRecord,
        category,
        registration_open: registrationOpen,
        max_team_size: maxTeamSize,
        registration_deadline: registrationDeadline,
        ...(cleanVideoUrl ? { video_url: cleanVideoUrl } : {}),
      };

      let { data, error } = await runDbWithRlsFallback(req, (db) =>
        db.from('alumni_events').insert([extendedRecord]).select().single()
      );

      // Compatibility fallback if phase 4 / 4.1 columns haven't been migrated yet & post doesn't require them
      if (error && isMissingEventColumnError(error)) {
        if (registrationOpen || category === 'event' || cleanVideoUrl) {
          if (storagePath && uploadDb?.storage) {
            await uploadDb.storage.from(EVENT_BUCKET).remove([storagePath]).catch(() => {});
          }
          return migrationErrorResponse(res, true);
        }
        ({ data, error } = await runDbWithRlsFallback(req, (db) =>
          db.from('alumni_events').insert([baseRecord]).select().single()
        ));
      }

      if (error) {
        if (storagePath && uploadDb?.storage) {
          await uploadDb.storage.from(EVENT_BUCKET).remove([storagePath]).catch(() => {});
        }
        if (isMissingTableError(error)) return migrationErrorResponse(res);
        return res.status(500).json({ error: error.message || 'Failed to save event.' });
      }

      return res.status(201).json({ event: data });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to create event.' });
    }
  });

  // ── PATCH /api/community/events/:id (Admin only) ──────────────────────────
  router.patch('/events/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      if (!supabase) {
        return res.status(503).json({ error: 'Database configuration is missing on backend.' });
      }
      const eventId = String(req.params.id || '').trim();
      if (!isValidUuid(eventId)) {
        return res.status(400).json({ error: 'Invalid event ID.' });
      }

      const body = req.body || {};
      const updates = { updated_at: new Date().toISOString() };

      if (body.title !== undefined) {
        const title = String(body.title || '').trim();
        if (title.length < 2 || title.length > 140) {
          return res.status(400).json({ error: 'Event title must be between 2 and 140 characters.' });
        }
        updates.title = title;
      }
      if (body.description !== undefined) {
        const desc = String(body.description || '').trim();
        if (desc.length > 600) {
          return res.status(400).json({ error: 'Description cannot exceed 600 characters.' });
        }
        updates.description = desc || null;
      }
      if (body.location !== undefined) {
        const loc = String(body.location || '').trim();
        if (loc.length > 120) {
          return res.status(400).json({ error: 'Location cannot exceed 120 characters.' });
        }
        updates.location = loc || null;
      }
      if (body.eventDate !== undefined || body.event_date !== undefined) {
        const rawDate = body.eventDate ?? body.event_date;
        const parsedDate = sanitizeEventDate(rawDate);
        if (rawDate && !parsedDate) {
          return res.status(400).json({ error: 'Event date must be YYYY-MM-DD.' });
        }
        updates.event_date = parsedDate;
        if (isPastEventDate(parsedDate)) {
          updates.category = 'memory';
          updates.registration_open = false;
          updates.registration_deadline = null;
        }
      }
      if (typeof body.isFeatured === 'boolean' || typeof body.is_featured === 'boolean') {
        const nextFeatured = Boolean(body.isFeatured ?? body.is_featured);
        if (nextFeatured) {
          await runDbWithRlsFallback(req, (db) =>
            db
              .from('alumni_events')
              .update({ is_featured: false, updated_at: new Date().toISOString() })
              .eq('is_featured', true)
              .neq('id', eventId)
          );
        }
        updates.is_featured = nextFeatured;
      }

      if (body.category !== undefined) {
        const nextCat = sanitizeEventCategory(body.category);
        if (!nextCat) {
          return res.status(400).json({ error: 'Category must be either "event" or "memory".' });
        }
        updates.category = nextCat;
        if (nextCat === 'memory') {
          updates.registration_open = false;
          updates.registration_deadline = null;
        }
      }
      if (typeof body.registrationOpen === 'boolean' || typeof body.registration_open === 'boolean') {
        const requestedOpen = Boolean(body.registrationOpen ?? body.registration_open);
        if (updates.category !== 'memory') {
          updates.registration_open = requestedOpen;
          if (requestedOpen && !updates.category) {
            updates.category = 'event';
          }
        }
      }
      if (body.maxTeamSize !== undefined || body.max_team_size !== undefined) {
        const parsedMax = sanitizeTeamSize(body.maxTeamSize ?? body.max_team_size, null);
        if (!parsedMax) {
          return res.status(400).json({ error: 'Max team size must be between 1 and 50.' });
        }
        updates.max_team_size = parsedMax;
      }
      if (body.registrationDeadline !== undefined || body.registration_deadline !== undefined) {
        const rawDeadline = body.registrationDeadline ?? body.registration_deadline;
        const parsedDeadline = sanitizeEventDate(rawDeadline);
        if (rawDeadline && !parsedDeadline) {
          return res.status(400).json({ error: 'Registration deadline must be YYYY-MM-DD.' });
        }
        updates.registration_deadline = parsedDeadline;
      }
      if (body.videoUrl !== undefined || body.video_url !== undefined) {
        const rawVideo = body.videoUrl ?? body.video_url;
        if (!rawVideo || String(rawVideo).trim() === '') {
          updates.video_url = null;
        } else {
          const parsedYt = parseSafeYouTubeUrl(String(rawVideo));
          if (!parsedYt) {
            return res.status(400).json({
              error: 'Video link must be a valid YouTube URL (youtube.com or youtu.be).',
            });
          }
          updates.video_url = parsedYt.url;
        }
      }

      const { data, error } = await runDbWithRlsFallback(req, (db) =>
        db
          .from('alumni_events')
          .update(updates)
          .eq('id', eventId)
          .select()
          .single()
      );

      if (error) {
        if (isMissingEventColumnError(error)) return migrationErrorResponse(res, true);
        if (isMissingTableError(error)) return migrationErrorResponse(res);
        return res.status(500).json({ error: error.message || 'Failed to update event.' });
      }
      if (!data) {
        return res.status(404).json({ error: 'Event not found.' });
      }

      return res.json({ event: data });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to update event.' });
    }
  });

  // ── DELETE /api/community/events/:id (Admin only) ─────────────────────────
  router.delete('/events/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      if (!supabase) {
        return res.status(503).json({ error: 'Database configuration is missing on backend.' });
      }
      const eventId = String(req.params.id || '').trim();
      if (!isValidUuid(eventId)) {
        return res.status(400).json({ error: 'Invalid event ID.' });
      }

      const { data: existing, error: findErr } = await runDbWithRlsFallback(req, (db) =>
        db
          .from('alumni_events')
          .select('id, storage_path')
          .eq('id', eventId)
          .maybeSingle()
      );

      if (findErr) {
        if (isMissingTableError(findErr)) return migrationErrorResponse(res);
        return res.status(500).json({ error: findErr.message || 'Failed to find event.' });
      }
      if (!existing) {
        return res.status(404).json({ error: 'Event not found.' });
      }

      const { error: delErr } = await runDbWithRlsFallback(req, (db) =>
        db.from('alumni_events').delete().eq('id', eventId)
      );

      if (delErr) {
        return res.status(500).json({ error: delErr.message || 'Failed to delete event.' });
      }

      if (existing.storage_path) {
        const { error: remErr } = await supabase.storage
          .from(EVENT_BUCKET)
          .remove([existing.storage_path]);
        if (remErr && isPermissionDeniedError(remErr)) {
          const authHeader = req.headers?.authorization || '';
          const userDb = authHeader && typeof createUserClient === 'function' ? createUserClient(authHeader) : null;
          if (userDb) {
            await userDb.storage.from(EVENT_BUCKET).remove([existing.storage_path]).catch(() => {});
          }
        }
      }

      return res.json({ deleted: true, id: eventId });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to delete event.' });
    }
  });

  // ── GET /api/community/chat ───────────────────────────────────────────────
  router.get('/chat', requireAuth, requireActiveCommunityMember, async (req, res) => {
    try {
      if (!supabase) {
        return res.status(503).json({ error: 'Database configuration is missing on backend.' });
      }

      const rawLimit = Number(req.query?.limit);
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 150) : 80;

      const { data, error } = await runDbWithRlsFallback(req, (db) =>
        db
          .from('alumni_chat_messages')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(limit)
      );

      if (error) {
        if (isMissingTableError(error)) return migrationErrorResponse(res);
        return res.status(500).json({ error: error.message || 'Failed to load group chat messages.' });
      }

      const messages = Array.isArray(data) ? [...data].reverse() : [];
      return res.json({ messages });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to load group chat.' });
    }
  });

  // ── POST /api/community/chat ──────────────────────────────────────────────
  router.post('/chat', requireAuth, requireActiveCommunityMember, async (req, res) => {
    try {
      if (!supabase) {
        return res.status(503).json({ error: 'Database configuration is missing on backend.' });
      }

      const text = String(req.body?.message || '').trim();
      if (!text) {
        return res.status(400).json({ error: 'Message cannot be empty.' });
      }
      if (text.length > 500) {
        return res.status(400).json({ error: 'Message cannot exceed 500 characters.' });
      }

      if (!req.auth.user?.id) {
        return res.status(401).json({ error: 'Valid authenticated user ID is required.' });
      }

      const senderRole = req.auth.isAdmin ? 'admin' : 'member';
      const senderName =
        req.auth.member?.name ||
        req.auth.user?.user_metadata?.display_name ||
        req.auth.user?.user_metadata?.full_name ||
        req.auth.user?.user_metadata?.name ||
        (req.auth.email ? req.auth.email.split('@')[0] : 'Alumni Member');
      const senderBatch = req.auth.member?.batch || (req.auth.isAdmin ? 'Admin' : '');
      const senderMemberId = req.auth.member?.member_id || (req.auth.isAdmin ? 'ADMIN' : null);

      const { data, error } = await runDbWithRlsFallback(req, (db) =>
        db
          .from('alumni_chat_messages')
          .insert([
            {
              sender_user_id: req.auth.user.id,
              sender_member_id: senderMemberId,
              sender_name: String(senderName).trim().slice(0, 120),
              sender_batch: senderBatch ? String(senderBatch).trim().slice(0, 40) : null,
              sender_role: senderRole,
              message: text,
            },
          ])
          .select()
          .single()
      );

      if (error) {
        if (isMissingTableError(error)) return migrationErrorResponse(res);
        return res.status(500).json({ error: error.message || 'Unable to post message.' });
      }

      return res.status(201).json({ message: data });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to send chat message.' });
    }
  });

  // ── GET /api/community/registrations (Admin only: view team registrations)
  router.get('/registrations', requireAuth, requireAdmin, async (req, res) => {
    try {
      if (!supabase) {
        return res.status(503).json({ error: 'Database configuration is missing on backend.' });
      }
      const eventId = req.query?.eventId ? String(req.query.eventId).trim() : '';
      if (eventId && !isValidUuid(eventId)) {
        return res.status(400).json({ error: 'Invalid event ID filter.' });
      }

      const { data, error } = await runDbWithRlsFallback(req, (db) => {
        let q = db
          .from('alumni_event_registrations')
          .select('*')
          .order('created_at', { ascending: false });
        if (eventId) q = q.eq('event_id', eventId);
        return q;
      });

      if (error) {
        if (isMissingTableError(error)) return migrationErrorResponse(res, true);
        return res.status(500).json({ error: error.message || 'Failed to load team registrations.' });
      }

      return res.json({ registrations: data || [] });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to load team registrations.' });
    }
  });

  // ── DELETE /api/community/registrations/:id (Admin only) ──────────────────
  router.delete('/registrations/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      if (!supabase) {
        return res.status(503).json({ error: 'Database configuration is missing on backend.' });
      }
      const regId = String(req.params.id || '').trim();
      if (!isValidUuid(regId)) {
        return res.status(400).json({ error: 'Invalid registration ID.' });
      }

      const { error } = await runDbWithRlsFallback(req, (db) =>
        db.from('alumni_event_registrations').delete().eq('id', regId)
      );

      if (error) {
        if (isMissingTableError(error)) return migrationErrorResponse(res, true);
        return res.status(500).json({ error: error.message || 'Failed to delete team registration.' });
      }

      return res.json({ deleted: true, id: regId });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to delete team registration.' });
    }
  });

  // ── DELETE /api/community/chat/:id ────────────────────────────────────────
  router.delete('/chat/:id', requireAuth, requireActiveCommunityMember, async (req, res) => {
    try {
      if (!supabase) {
        return res.status(503).json({ error: 'Database configuration is missing on backend.' });
      }
      const messageId = String(req.params.id || '').trim();
      if (!isValidUuid(messageId)) {
        return res.status(400).json({ error: 'Invalid message ID.' });
      }

      const { data: existing, error: findErr } = await runDbWithRlsFallback(req, (db) =>
        db
          .from('alumni_chat_messages')
          .select('id, sender_user_id')
          .eq('id', messageId)
          .maybeSingle()
      );

      if (findErr) {
        if (isMissingTableError(findErr)) return migrationErrorResponse(res);
        return res.status(500).json({ error: findErr.message || 'Failed to locate message.' });
      }
      if (!existing) {
        return res.status(404).json({ error: 'Message not found.' });
      }

      const isOwner = existing.sender_user_id && existing.sender_user_id === req.auth.user?.id;
      if (!req.auth.isAdmin && !isOwner) {
        return res.status(403).json({ error: 'Forbidden: You can only delete your own messages.' });
      }

      const { error: delErr } = await runDbWithRlsFallback(req, (db) =>
        db.from('alumni_chat_messages').delete().eq('id', messageId)
      );

      if (delErr) {
        return res.status(500).json({ error: delErr.message || 'Failed to delete message.' });
      }

      return res.json({ deleted: true, id: messageId });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to delete message.' });
    }
  });

  return router;
}

const router = createCommunityRouter();
router.createCommunityRouter = createCommunityRouter;
router.isSafeHttpsUrl = isSafeHttpsUrl;
router.parseSafeYouTubeUrl = parseSafeYouTubeUrl;
router.parseImageDataUrl = parseImageDataUrl;
router.sanitizeEventDate = sanitizeEventDate;

module.exports = router;
