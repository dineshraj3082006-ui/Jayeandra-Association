const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

const { createApp } = require('../index');
const { requireAdmin } = require('../middleware/auth');
const {
  createCommunityRouter,
  isSafeHttpsUrl,
  parseSafeYouTubeUrl,
  parseImageDataUrl,
  sanitizeEventDate,
} = require('../routes/communityRoutes');

function createInMemoryCommunityDb({ events = [], chatMessages = [], registrations = [], simulateMissingTable = false } = {}) {
  const bucketUploads = [];
  const bucketRemovals = [];
  let bucketCreated = false;
  let seq = 1;

  const missingErr = {
    code: '42P01',
    message: 'relation "public.alumni_events" does not exist',
  };

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function makeTableQuery(tableName) {
    const store =
      tableName === 'alumni_events'
        ? events
        : tableName === 'alumni_event_registrations'
        ? registrations
        : chatMessages;
    let filters = [];
    let neqFilters = [];
    let orderSpecs = [];
    let limitNum = null;
    let mode = 'select';
    let payload = null;
    let wantSingle = false;

    const builder = {
      select() {
        return builder;
      },
      insert(rows) {
        mode = 'insert';
        payload = rows;
        return builder;
      },
      update(vals) {
        mode = 'update';
        payload = vals;
        return builder;
      },
      delete() {
        mode = 'delete';
        return builder;
      },
      eq(col, val) {
        filters.push([col, val]);
        return builder;
      },
      neq(col, val) {
        neqFilters.push([col, val]);
        return builder;
      },
      order(col, opts = {}) {
        orderSpecs.push({ col, ascending: opts.ascending !== false });
        return builder;
      },
      limit(n) {
        limitNum = n;
        return builder;
      },
      single() {
        wantSingle = true;
        return builder;
      },
      maybeSingle() {
        wantSingle = true;
        return builder;
      },
      then(resolve, reject) {
        try {
          if (simulateMissingTable) {
            resolve({ data: null, error: missingErr });
            return;
          }

          const matches = (row) =>
            filters.every(([c, v]) => row[c] === v) &&
            neqFilters.every(([c, v]) => row[c] !== v);

          if (mode === 'insert') {
            const inserted = (Array.isArray(payload) ? payload : [payload]).map((item) => {
              const id =
                item.id ||
                `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;
              const row = {
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                ...item,
                id,
              };
              store.push(row);
              return clone(row);
            });
            resolve({ data: wantSingle ? inserted[0] : inserted, error: null });
            return;
          }

          if (mode === 'update') {
            const updatedRows = [];
            for (let i = 0; i < store.length; i += 1) {
              if (matches(store[i])) {
                store[i] = { ...store[i], ...payload };
                updatedRows.push(clone(store[i]));
              }
            }
            resolve({
              data: wantSingle ? updatedRows[0] || null : updatedRows,
              error: null,
            });
            return;
          }

          if (mode === 'delete') {
            const removed = [];
            for (let i = store.length - 1; i >= 0; i -= 1) {
              if (matches(store[i])) {
                removed.push(clone(store[i]));
                store.splice(i, 1);
              }
            }
            resolve({
              data: wantSingle ? removed[0] || null : removed,
              error: null,
            });
            return;
          }

          let rows = store.filter(matches).map(clone);
          for (let i = orderSpecs.length - 1; i >= 0; i -= 1) {
            const { col, ascending } = orderSpecs[i];
            rows.sort((a, b) => {
              const av = a[col] ?? '';
              const bv = b[col] ?? '';
              if (av === bv) return 0;
              const cmp = av > bv ? 1 : -1;
              return ascending ? cmp : -cmp;
            });
          }
          if (typeof limitNum === 'number') {
            rows = rows.slice(0, limitNum);
          }
          resolve({
            data: wantSingle ? rows[0] || null : rows,
            error: null,
          });
        } catch (err) {
          if (reject) reject(err);
        }
      },
    };
    return builder;
  }

  return {
    _uploads: bucketUploads,
    _removals: bucketRemovals,
    isBucketCreated: () => bucketCreated,
    from(table) {
      return makeTableQuery(table);
    },
    storage: {
      async getBucket() {
        return bucketCreated
          ? { data: { id: 'event-photos' }, error: null }
          : { data: null, error: { message: 'Not found' } };
      },
      async createBucket() {
        bucketCreated = true;
        return { data: { name: 'event-photos' }, error: null };
      },
      from() {
        return {
          async upload(key, buf, opts) {
            bucketUploads.push({ key, size: buf.length, contentType: opts?.contentType });
            return { data: { path: key }, error: null };
          },
          getPublicUrl(key) {
            return { data: { publicUrl: `https://cdn.example.supabase.co/storage/v1/object/public/event-photos/${key}` } };
          },
          async remove(paths) {
            bucketRemovals.push(...paths);
            return { data: paths, error: null };
          },
        };
      },
    },
  };
}

async function requestJson(app, method, path, body = null, headers = {}) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${addr.port}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

describe('Community Helpers Validation', () => {
  it('validates only safe https URLs and YYYY-MM-DD dates', () => {
    assert.equal(isSafeHttpsUrl('https://example.com/photo.jpg'), true);
    assert.equal(isSafeHttpsUrl('http://example.com/photo.jpg'), false);
    assert.equal(isSafeHttpsUrl(`java${'script:alert(1)'}`), false);
    assert.equal(sanitizeEventDate('2026-12-20'), '2026-12-20');
    assert.equal(sanitizeEventDate('20/12/2026'), null);
  });

  it('parses base64 PNG/JPEG/WebP data URLs safely', () => {
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
    const parsed = parseImageDataUrl(tinyPng);
    assert.equal(parsed.mimeType, 'image/png');
    assert.equal(parsed.ext, 'png');
    assert.equal(parsed.tooLarge, false);
    assert.equal(Buffer.isBuffer(parsed.buffer), true);
    assert.equal(parseImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), null);
  });
});

describe('Community Unauthenticated Access Protection', () => {
  it('blocks unauthenticated requests on /api/community endpoints with 401', async () => {
    const app = createApp();
    const ev = await requestJson(app, 'GET', '/api/community/events');
    const chatGet = await requestJson(app, 'GET', '/api/community/chat');
    const chatPost = await requestJson(app, 'POST', '/api/community/chat', { message: 'hello' });

    assert.equal(ev.status, 401);
    assert.equal(chatGet.status, 401);
    assert.equal(chatPost.status, 401);
  });
});

describe('Community Events & Alumni Group Chat Routes', () => {
  let activeAuth;
  let db;
  let app;

  beforeEach(() => {
    activeAuth = {
      user: { id: 'user-member-1', email: 'member@sjsv.in' },
      email: 'member@sjsv.in',
      isAdmin: false,
      member: { id: 'm1', member_id: 'ALM005', name: 'Arunkumar', batch: '23-24', is_active: true },
    };

    db = createInMemoryCommunityDb();
    app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use(
      '/api/community',
      createCommunityRouter({
        supabase: db,
        requireAuth: (req, _res, next) => {
          req.auth = activeAuth;
          next();
        },
        requireAdmin,
      })
    );
  });

  it('rejects non-admin attempts to publish or delete event photos (403)', async () => {
    const postRes = await requestJson(app, 'POST', '/api/community/events', {
      title: 'Unauthorized Event',
      imageUrl: 'https://example.com/photo.jpg',
    });
    assert.equal(postRes.status, 403);
  });

  it('allows admin to upload an event photo and exposes it to active members', async () => {
    activeAuth = {
      user: { id: 'user-admin-1', email: 'admin@sjsv.in' },
      email: 'admin@sjsv.in',
      isAdmin: true,
      member: null,
    };

    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
    const createRes = await requestJson(app, 'POST', '/api/community/events', {
      title: 'Silver Jubilee Alumni Meet',
      description: 'Batch 23-24 gathered at Villupuram campus.',
      eventDate: '2026-12-15',
      location: 'Main Auditorium',
      imageDataUrl: tinyPng,
      isFeatured: true,
    });

    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.event.title, 'Silver Jubilee Alumni Meet');
    assert.equal(createRes.json.event.is_featured, true);
    assert.equal(db.isBucketCreated(), true);
    assert.equal(db._uploads.length, 1);

    // Switch back to regular active member and fetch events
    activeAuth = {
      user: { id: 'user-member-1', email: 'member@sjsv.in' },
      email: 'member@sjsv.in',
      isAdmin: false,
      member: { id: 'm1', member_id: 'ALM005', name: 'Arunkumar', batch: '23-24', is_active: true },
    };

    const listRes = await requestJson(app, 'GET', '/api/community/events');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.events.length, 1);
    assert.equal(listRes.json.events[0].title, 'Silver Jubilee Alumni Meet');
  });

  it('cleans up storage object when admin deletes an uploaded event', async () => {
    activeAuth = {
      user: { id: 'user-admin-1', email: 'admin@sjsv.in' },
      isAdmin: true,
      member: null,
    };

    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
    const created = await requestJson(app, 'POST', '/api/community/events', {
      title: 'Founders Day Photo',
      imageDataUrl: tinyPng,
    });

    const delRes = await requestJson(app, 'DELETE', `/api/community/events/${created.json.event.id}`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.json.deleted, true);
    assert.equal(db._removals.length, 1);
  });

  it('blocks inactive members from reading or sending group chat messages', async () => {
    activeAuth.member.is_active = false;
    const chatGet = await requestJson(app, 'GET', '/api/community/chat');
    const chatPost = await requestJson(app, 'POST', '/api/community/chat', { message: 'Hello?' });
    assert.equal(chatGet.status, 403);
    assert.equal(chatPost.status, 403);
  });

  it('lets signed-in members and admins post/read group chat with authoritative identity and ownership delete', async () => {
    // Member 1 sends a message (attempts to spoof sender_name & sender_role in body, must be ignored)
    const sent1 = await requestJson(app, 'POST', '/api/community/chat', {
      message: 'Happy reunion everyone!',
      sender_name: 'Spoofed Admin',
      sender_role: 'admin',
    });
    assert.equal(sent1.status, 201);
    assert.equal(sent1.json.message.sender_name, 'Arunkumar');
    assert.equal(sent1.json.message.sender_role, 'member');
    assert.equal(sent1.json.message.sender_member_id, 'ALM005');

    // Member 2 tries to delete Member 1's message -> 403
    activeAuth = {
      user: { id: 'user-member-2', email: 'other@sjsv.in' },
      isAdmin: false,
      member: { id: 'm2', member_id: 'ALM009', name: 'Dinesh', batch: '23-24', is_active: true },
    };
    const badDel = await requestJson(app, 'DELETE', `/api/community/chat/${sent1.json.message.id}`);
    assert.equal(badDel.status, 403);

    // Member 2 posts a reply
    const sent2 = await requestJson(app, 'POST', '/api/community/chat', {
      message: 'Glad to reconnect here!',
    });
    assert.equal(sent2.status, 201);

    // Member 2 reads chat chronologically
    const feed = await requestJson(app, 'GET', '/api/community/chat');
    assert.equal(feed.status, 200);
    assert.equal(feed.json.messages.length, 2);
    assert.equal(feed.json.messages[0].message, 'Happy reunion everyone!');
    assert.equal(feed.json.messages[1].message, 'Glad to reconnect here!');
  });

  it('returns MIGRATION_REQUIRED 503 when tables have not been created yet', async () => {
    const unmigratedDb = createInMemoryCommunityDb({ simulateMissingTable: true });
    const unmigratedApp = express();
    unmigratedApp.use(express.json());
    unmigratedApp.use(
      '/api/community',
      createCommunityRouter({
        supabase: unmigratedDb,
        requireAuth: (req, _res, next) => {
          req.auth = activeAuth;
          next();
        },
        requireAdmin,
      })
    );

    const res = await requestJson(unmigratedApp, 'GET', '/api/community/chat');
    assert.equal(res.status, 503);
    assert.equal(res.json.code, 'MIGRATION_REQUIRED');
  });

  it('recovers from 42501 permission denied on default client by using createUserClient with verified auth header', async () => {
    const deniedDb = {
      from() {
        const errResult = { data: null, error: { code: '42501', message: 'permission denied for table alumni_events' } };
        const b = {
          select: () => b,
          order: () => b,
          then: (resolve) => resolve(errResult),
        };
        return b;
      },
    };
    const rlsDb = createInMemoryCommunityDb({
      events: [{ id: 'ev-rls', title: 'Campus Reunion Photo', image_url: 'https://example.com/a.jpg', is_featured: true }],
    });

    const fallbackApp = express();
    fallbackApp.use(express.json());
    fallbackApp.use(
      '/api/community',
      createCommunityRouter({
        supabase: deniedDb,
        requireAuth: (req, _res, next) => {
          req.auth = activeAuth;
          next();
        },
        requireAdmin,
        createUserClient: (authHeader) => (authHeader === 'Bearer verified-jwt' ? rlsDb : null),
      })
    );

    const okRes = await requestJson(fallbackApp, 'GET', '/api/community/events', null, {
      Authorization: 'Bearer verified-jwt',
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.json.events.length, 1);
    assert.equal(okRes.json.events[0].title, 'Campus Reunion Photo');
  });

  it('exposes public events, allows team registration on open events, and restricts registration roster to admins', async () => {
    activeAuth = {
      user: { id: 'user-admin-1', email: 'admin@sjsv.in' },
      email: 'admin@sjsv.in',
      isAdmin: true,
      member: null,
    };

    const createEvRes = await requestJson(app, 'POST', '/api/community/events', {
      title: 'Alumni Cricket League',
      description: 'Inter-batch cricket tournament.',
      eventDate: '2027-01-20',
      location: 'School Ground',
      imageUrl: 'https://example.com/cricket.jpg',
      category: 'event',
      registrationOpen: true,
      maxTeamSize: 4,
    });
    assert.equal(createEvRes.status, 201);
    const createdEventId = createEvRes.json.event.id;

    // Public read exposes events without authentication
    const pubList = await requestJson(app, 'GET', '/api/community/public/events');
    assert.equal(pubList.status, 200);
    assert.equal(pubList.json.events[0].title, 'Alumni Cricket League');
    assert.equal(pubList.json.events[0].team_count, 0);

    // Team exceeding max_team_size rejected (400)
    const oversizedRes = await requestJson(app, 'POST', `/api/community/public/events/${createdEventId}/register`, {
      teamName: 'Oversized Team',
      captainName: 'Ravi',
      captainEmail: 'ravi@example.com',
      captainPhone: '9876543210',
      teamSize: 7,
    });
    assert.equal(oversizedRes.status, 400);

    // Valid team registration succeeds (201)
    const regRes = await requestJson(app, 'POST', `/api/community/public/events/${createdEventId}/register`, {
      teamName: 'Batch 23 Strikers',
      captainName: 'Ravi',
      captainEmail: 'ravi@example.com',
      captainPhone: '9876543210',
      batch: '23-24',
      teamSize: 4,
      memberNames: 'Ravi, Karthik, Bala, Mani',
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.json.registration.team_name, 'Batch 23 Strikers');

    // Public list reflects team_count = 1 without PII
    const pubAfter = await requestJson(app, 'GET', '/api/community/public/events');
    assert.equal(pubAfter.json.events[0].team_count, 1);

    // Non-admin cannot view registration PII roster (403)
    activeAuth = {
      user: { id: 'user-member-1', email: 'member@sjsv.in' },
      email: 'member@sjsv.in',
      isAdmin: false,
      member: { id: 'm1', member_id: 'ALM005', name: 'Arunkumar', is_active: true },
    };
    const memberRosterRes = await requestJson(app, 'GET', '/api/community/registrations');
    assert.equal(memberRosterRes.status, 403);

    // Admin can view and delete registration entry (200)
    activeAuth = {
      user: { id: 'user-admin-1', email: 'admin@sjsv.in' },
      email: 'admin@sjsv.in',
      isAdmin: true,
      member: null,
    };
    const adminRosterRes = await requestJson(app, 'GET', `/api/community/registrations?eventId=${createdEventId}`);
    assert.equal(adminRosterRes.status, 200);
    assert.equal(adminRosterRes.json.registrations.length, 1);
    assert.equal(adminRosterRes.json.registrations[0].captain_email, 'ravi@example.com');

    const delRegRes = await requestJson(app, 'DELETE', `/api/community/registrations/${adminRosterRes.json.registrations[0].id}`);
    assert.equal(delRegRes.status, 200);
  });

  it('validates YouTube video URLs, auto-populates thumbnail, and rejects unsafe video links', async () => {
    const validWatch = parseSafeYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s');
    assert.equal(validWatch.videoId, 'dQw4w9WgXcQ');
    assert.equal(validWatch.url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s');
    assert.equal(validWatch.thumbnailUrl, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

    const validShort = parseSafeYouTubeUrl('https://youtu.be/abc123XYZ_9');
    assert.equal(validShort.url, 'https://www.youtube.com/watch?v=abc123XYZ_9');
    assert.equal(parseSafeYouTubeUrl('https://evil.com/watch?v=dQw4w9WgXcQ'), null);
    assert.equal(parseSafeYouTubeUrl(['javascript', ':alert(1)'].join('')), null);

    activeAuth = {
      user: { id: 'user-admin-1', email: 'admin@sjsv.in' },
      email: 'admin@sjsv.in',
      isAdmin: true,
      member: null,
    };

    const badVidRes = await requestJson(app, 'POST', '/api/community/events', {
      title: 'Invalid External Video',
      category: 'memory',
      videoUrl: 'https://evil.example.com/video.mp4',
    });
    assert.equal(badVidRes.status, 400);

    const ytCreateRes = await requestJson(app, 'POST', '/api/community/events', {
      title: '2025 Alumni Meet Highlights',
      description: 'Full alumni meet video recap.',
      category: 'memory',
      registrationOpen: true,
      videoUrl: 'https://youtu.be/dQw4w9WgXcQ',
      isFeatured: true,
    });
    assert.equal(ytCreateRes.status, 201);
    assert.equal(ytCreateRes.json.event.video_url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal(ytCreateRes.json.event.image_url, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    assert.equal(ytCreateRes.json.event.registration_open, false);

    const pubRes = await requestJson(app, 'GET', '/api/community/public/events');
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.json.events[0].video_url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal(pubRes.json.events[0].registration_open, false);

    // Past-dated post (e.g. 2022-07-02) is automatically classified as Memory with no registration
    const pastEventRes = await requestJson(app, 'POST', '/api/community/events', {
      title: 'Alumini Meet (2022)',
      eventDate: '2022-07-02',
      category: 'event',
      registrationOpen: true,
      videoUrl: 'https://youtu.be/dQw4w9WgXcQ',
    });
    assert.equal(pastEventRes.status, 201);
    assert.equal(pastEventRes.json.event.category, 'memory');
    assert.equal(pastEventRes.json.event.registration_open, false);
  });
});
