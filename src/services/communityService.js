import { supabase } from '../supabase';

const EVENT_BUCKET = 'event-photos';
const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_FILE_BYTES = 10 * 1024 * 1024;
const MAX_UPLOAD_DIMENSION = 1440;
const FALLBACK_DIRECT_FILE_LIMIT = 2.8 * 1024 * 1024;

function getApiBaseUrl() {
  return (process.env.REACT_APP_API_BASE_URL || '').trim().replace(/\/+$/, '');
}

async function getValidAccessToken(forceRefresh = false) {
  try {
    const { data } = await supabase.auth.getSession();
    const session = data?.session || null;
    const expiresAtMs = session?.expires_at ? Number(session.expires_at) * 1000 : 0;
    const isExpiredOrSoon = Boolean(expiresAtMs && expiresAtMs <= Date.now() + 60 * 1000);

    if (
      (forceRefresh || !session?.access_token || isExpiredOrSoon) &&
      typeof supabase.auth.refreshSession === 'function'
    ) {
      const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
      if (!refreshErr && refreshed?.session?.access_token) {
        return refreshed.session.access_token;
      }
      if (isExpiredOrSoon || forceRefresh) {
        return '';
      }
    }

    return session?.access_token || '';
  } catch {
    return '';
  }
}

function mapSupabaseSchemaError(err, fallbackMsg) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  const isMissingTable =
    code === '42P01' ||
    code === 'PGRST205' ||
    /schema cache|does not exist|could not find the table/i.test(msg);

  const out = new Error(
    isMissingTable
      ? 'Database tables for Event Photos and Alumni Chat are not created yet. Run supabase/migrations/20261220140000_events_and_group_chat.sql in your Supabase SQL Editor.'
      : msg || fallbackMsg
  );
  if (isMissingTable) {
    out.code = 'MIGRATION_REQUIRED';
    out.status = 503;
  }
  return out;
}

function dataUrlToBlob(dataUrl) {
  const match = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/i);
  if (!match) {
    throw new Error('Invalid image file. Upload a JPG, PNG, or WebP photo.');
  }
  const mimeType = match[1].toLowerCase();
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const binary = atob(match[2].replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return {
    mimeType,
    ext,
    blob: new Blob([bytes], { type: mimeType }),
  };
}

/**
 * Call backend /api/community route, transparently falling back to authenticated
 * Supabase RLS + Storage when local Express (port 5000) is not running.
 */
async function callCommunityWithFallback(path, init, supabaseFallback) {
  const url = `${getApiBaseUrl()}/api/community${path}`;
  const buildHeaders = (token) => ({
    'Content-Type': 'application/json',
    ...(init?.headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });

  let networkUnreachable = false;
  let res = null;
  let data = null;

  try {
    const firstToken = await getValidAccessToken(false);
    res = await fetch(url, { ...init, headers: buildHeaders(firstToken) });

    if (res.status === 401) {
      const refreshedToken = await getValidAccessToken(true);
      if (refreshedToken) {
        res = await fetch(url, { ...init, headers: buildHeaders(refreshedToken) });
      }
    }

    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } catch {
    networkUnreachable = true;
  }

  // Fallback when /api/community proxy is unavailable locally OR backend service role
  // lacks table grants (42501 permission denied) so the signed-in RLS session can fulfill it.
  const shouldFallbackToClient = Boolean(
    networkUnreachable ||
    (res && !res.ok && data === null && res.status >= 404) ||
    (res && res.status === 500 && /permission denied/i.test(String(data?.error || '')))
  );

  if (shouldFallbackToClient && typeof supabaseFallback === 'function') {
    return supabaseFallback();
  }

  if (!res || !res.ok) {
    const err = new Error(data?.error || `Community request failed (${res?.status || 'network'}).`);
    err.status = res?.status || 503;
    err.code = data?.code || null;
    throw err;
  }

  return data;
}

export function toAppEvent(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title || '',
    description: row.description || '',
    eventDate: row.event_date || row.eventDate || '',
    location: row.location || '',
    imageUrl: row.image_url || row.imageUrl || '',
    storagePath: row.storage_path || row.storagePath || null,
    isFeatured: Boolean(row.is_featured ?? row.isFeatured),
    createdByName: row.created_by_name || row.createdByName || 'Administration',
    createdAt: row.created_at || row.createdAt || '',
  };
}

export function toAppChatMessage(row) {
  if (!row) return null;
  return {
    id: row.id,
    senderUserId: row.sender_user_id || row.senderUserId || '',
    senderMemberId: row.sender_member_id || row.senderMemberId || '',
    senderName: row.sender_name || row.senderName || 'Alumnus',
    senderBatch: row.sender_batch || row.senderBatch || '',
    senderRole: row.sender_role || row.senderRole || 'member',
    message: row.message || '',
    createdAt: row.created_at || row.createdAt || '',
  };
}

export async function fetchEvents() {
  const data = await callCommunityWithFallback('/events', { method: 'GET' }, async () => {
    const { data: rows, error } = await supabase
      .from('alumni_events')
      .select('*')
      .order('is_featured', { ascending: false })
      .order('event_date', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (error) throw mapSupabaseSchemaError(error, 'Failed to load events.');
    return { events: rows || [] };
  });
  return Array.isArray(data?.events) ? data.events.map(toAppEvent) : [];
}

export async function createEvent(payload) {
  const data = await callCommunityWithFallback(
    '/events',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    async () => {
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      const user = authData?.user;
      if (authErr || !user?.id) {
        throw new Error('Authentication required to publish an event photo.');
      }

      let finalImageUrl = '';
      let storagePath = null;

      if (payload.imageDataUrl) {
        const { mimeType, ext, blob } = dataUrlToBlob(payload.imageDataUrl);
        const fileKey = `events/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
        const bucket = supabase.storage.from(EVENT_BUCKET);
        const { error: uploadErr } = await bucket.upload(fileKey, blob, {
          contentType: mimeType,
          upsert: false,
        });
        if (uploadErr) {
          throw mapSupabaseSchemaError(
            uploadErr,
            'Could not upload event photo to Supabase Storage. Ensure the event-photos bucket migration has been applied.'
          );
        }
        const { data: pub } = bucket.getPublicUrl(fileKey);
        finalImageUrl = pub?.publicUrl || '';
        storagePath = fileKey;
      } else if (payload.imageUrl) {
        finalImageUrl = String(payload.imageUrl).trim();
      }

      if (payload.isFeatured) {
        await supabase
          .from('alumni_events')
          .update({ is_featured: false, updated_at: new Date().toISOString() })
          .eq('is_featured', true);
      }

      const createdByName =
        user.user_metadata?.display_name ||
        user.user_metadata?.full_name ||
        'Administrator';

      const { data: row, error } = await supabase
        .from('alumni_events')
        .insert([
          {
            title: String(payload.title || '').trim(),
            description: payload.description ? String(payload.description).trim() : null,
            event_date: payload.eventDate || null,
            location: payload.location ? String(payload.location).trim() : null,
            image_url: finalImageUrl,
            storage_path: storagePath,
            is_featured: Boolean(payload.isFeatured),
            created_by: user.id,
            created_by_name: createdByName,
          },
        ])
        .select()
        .single();

      if (error) {
        if (storagePath && supabase.storage) {
          await supabase.storage.from(EVENT_BUCKET).remove([storagePath]).catch(() => {});
        }
        throw mapSupabaseSchemaError(error, 'Failed to publish event.');
      }

      return { event: row };
    }
  );
  return toAppEvent(data?.event);
}

export async function updateEvent(id, payload) {
  const data = await callCommunityWithFallback(
    `/events/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    async () => {
      const updates = { updated_at: new Date().toISOString() };
      if (payload.title !== undefined) updates.title = String(payload.title).trim();
      if (payload.description !== undefined) updates.description = payload.description || null;
      if (payload.location !== undefined) updates.location = payload.location || null;
      if (payload.eventDate !== undefined) updates.event_date = payload.eventDate || null;
      if (typeof payload.isFeatured === 'boolean') {
        if (payload.isFeatured) {
          await supabase
            .from('alumni_events')
            .update({ is_featured: false, updated_at: new Date().toISOString() })
            .eq('is_featured', true)
            .neq('id', id);
        }
        updates.is_featured = payload.isFeatured;
      }

      const { data: row, error } = await supabase
        .from('alumni_events')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (error) throw mapSupabaseSchemaError(error, 'Failed to update event.');
      return { event: row };
    }
  );
  return toAppEvent(data?.event);
}

export async function deleteEvent(id) {
  return callCommunityWithFallback(
    `/events/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    async () => {
      const { data: existing, error: findErr } = await supabase
        .from('alumni_events')
        .select('id, storage_path')
        .eq('id', id)
        .maybeSingle();

      if (findErr) throw mapSupabaseSchemaError(findErr, 'Failed to locate event.');

      const { error: delErr } = await supabase.from('alumni_events').delete().eq('id', id);
      if (delErr) throw mapSupabaseSchemaError(delErr, 'Failed to delete event.');

      if (existing?.storage_path && supabase.storage) {
        await supabase.storage.from(EVENT_BUCKET).remove([existing.storage_path]).catch(() => {});
      }
      return { deleted: true, id };
    }
  );
}

export async function fetchChatMessages(limit = 80) {
  const data = await callCommunityWithFallback(
    `/chat?limit=${encodeURIComponent(limit)}`,
    { method: 'GET' },
    async () => {
      const { data: rows, error } = await supabase
        .from('alumni_chat_messages')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) throw mapSupabaseSchemaError(error, 'Failed to load alumni chat.');
      return { messages: Array.isArray(rows) ? [...rows].reverse() : [] };
    }
  );
  return Array.isArray(data?.messages) ? data.messages.map(toAppChatMessage) : [];
}

export async function sendChatMessage(message) {
  const data = await callCommunityWithFallback(
    '/chat',
    {
      method: 'POST',
      body: JSON.stringify({ message }),
    },
    async () => {
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      const user = authData?.user;
      if (authErr || !user?.id) {
        throw new Error('Please sign in to send chat messages.');
      }

      let isAdminUser = false;
      try {
        const { data: roleRes } = await supabase.rpc('get_my_role');
        isAdminUser = roleRes === 'admin';
      } catch {
        isAdminUser = user.app_metadata?.role === 'admin';
      }

      let memberRow = null;
      if (!isAdminUser) {
        const { data: mRow } = await supabase
          .from('members')
          .select('member_id, name, batch')
          .eq('user_id', user.id)
          .maybeSingle();
        memberRow = mRow || null;
      }

      const senderName =
        memberRow?.name ||
        user.user_metadata?.display_name ||
        user.user_metadata?.full_name ||
        (user.email ? user.email.split('@')[0] : 'Alumni Member');

      const { data: row, error } = await supabase
        .from('alumni_chat_messages')
        .insert([
          {
            sender_user_id: user.id,
            sender_member_id: memberRow?.member_id || (isAdminUser ? 'ADMIN' : null),
            sender_name: String(senderName).trim().slice(0, 120),
            sender_batch: memberRow?.batch || (isAdminUser ? 'Admin' : null),
            sender_role: isAdminUser ? 'admin' : 'member',
            message: String(message || '').trim(),
          },
        ])
        .select()
        .single();

      if (error) throw mapSupabaseSchemaError(error, 'Failed to send chat message.');
      return { message: row };
    }
  );
  return toAppChatMessage(data?.message);
}

export async function deleteChatMessage(id) {
  return callCommunityWithFallback(
    `/chat/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    async () => {
      const { error } = await supabase.from('alumni_chat_messages').delete().eq('id', id);
      if (error) throw mapSupabaseSchemaError(error, 'Failed to delete chat message.');
      return { deleted: true, id };
    }
  );
}

/**
 * Subscribe to Realtime updates on chat messages and event photos when available.
 * Safe no-op cleanup if Realtime or Supabase client is unconfigured.
 */
export function subscribeToCommunityUpdates({ onChatChange, onEventsChange } = {}) {
  if (typeof supabase?.channel !== 'function') {
    return () => {};
  }

  let channel = null;
  try {
    channel = supabase.channel('alumni-community-live');
    if (typeof onChatChange === 'function') {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'alumni_chat_messages' },
        () => onChatChange()
      );
    }
    if (typeof onEventsChange === 'function') {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'alumni_events' },
        () => onEventsChange()
      );
    }
    channel.subscribe();
  } catch {
    return () => {};
  }

  return () => {
    try {
      if (channel && typeof supabase?.removeChannel === 'function') {
        supabase.removeChannel(channel);
      }
    } catch {
      // Ignore cleanup error
    }
  };
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Resize and compress a selected image file before upload so mobile captures
 * stay crisp while comfortably fitting Vercel's serverless payload limits.
 */
export async function compressEventImageFile(file) {
  if (!file) {
    throw new Error('No photo selected.');
  }
  const mime = String(file.type || '').toLowerCase();
  if (!ACCEPTED_IMAGE_TYPES.has(mime)) {
    throw new Error('Only JPG, PNG, and WebP photos are supported.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Photo must be smaller than 10 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    if (file.size > FALLBACK_DIRECT_FILE_LIMIT) {
      throw new Error('Photo must be under 2.8 MB in this environment.');
    }
    return rawDataUrl;
  }

  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to process selected image.'));
      el.src = rawDataUrl;
    });

    const width = img.naturalWidth || img.width || 1200;
    const height = img.naturalHeight || img.height || 800;
    const scale = Math.min(1, MAX_UPLOAD_DIMENSION / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return rawDataUrl;
    }
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    const outputType = mime === 'image/png' ? 'image/jpeg' : mime;
    const compressed = canvas.toDataURL(outputType === 'image/webp' ? 'image/webp' : 'image/jpeg', 0.84);
    if (compressed && compressed.startsWith('data:image/')) {
      return compressed;
    }
    return rawDataUrl;
  } catch {
    if (file.size > FALLBACK_DIRECT_FILE_LIMIT) {
      throw new Error('Unable to optimize photo. Try a smaller file under 2.8 MB.');
    }
    return rawDataUrl;
  }
}
