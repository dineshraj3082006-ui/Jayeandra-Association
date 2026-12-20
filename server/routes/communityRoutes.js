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
    /relation ['"]?(?:public\.)?(?:alumni_events|alumni_chat_messages)['"]? does not exist/i.test(msg) ||
    /could not find the table/i.test(msg)
  );
}

function isPermissionDeniedError(err) {
  if (!err) return false;
  return (
    String(err.code || '') === '42501' ||
    /permission denied/i.test(String(err.message || ''))
  );
}

function migrationErrorResponse(res) {
  return res.status(503).json({
    code: 'MIGRATION_REQUIRED',
    error:
      'Community tables are not initialized yet. Apply supabase/migrations/20261220140000_events_and_group_chat.sql in Supabase SQL Editor.',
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

      return res.json({ events: data || [] });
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
        if (!isSafeHttpsUrl(candidateUrl)) {
          return res.status(400).json({
            error: 'Photo URL must be a valid https:// image address.',
          });
        }
        finalImageUrl = candidateUrl;
      } else {
        return res.status(400).json({
          error: 'Please upload an event photo or provide a valid HTTPS image URL.',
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

      const { data, error } = await runDbWithRlsFallback(req, (db) =>
        db
          .from('alumni_events')
          .insert([
            {
              title,
              description: description || null,
              event_date: eventDate,
              location: location || null,
              image_url: finalImageUrl,
              storage_path: storagePath,
              is_featured: isFeatured,
              created_by: req.auth.user?.id || null,
              created_by_name: createdByName,
            },
          ])
          .select()
          .single()
      );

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

      const { data, error } = await runDbWithRlsFallback(req, (db) =>
        db
          .from('alumni_events')
          .update(updates)
          .eq('id', eventId)
          .select()
          .single()
      );

      if (error) {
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
router.parseImageDataUrl = parseImageDataUrl;
router.sanitizeEventDate = sanitizeEventDate;

module.exports = router;
