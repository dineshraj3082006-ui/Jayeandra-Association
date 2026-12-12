const { supabase, supabaseAuthClient } = require('../config/env');

function isPermissionDeniedError(err) {
  if (!err) return false;
  return (
    String(err.code || '') === '42501' ||
    /permission denied/i.test(String(err.message || ''))
  );
}

async function resolveAuthoritativeAdmin(authUser, linkedMember) {
  // Never trust user-editable authUser.user_metadata.role.
  let adminTableEnforced = false;

  if (authUser.id) {
    try {
      const { data: ownAdminRow, error: ownErr } = await supabase
        .from('admin_users')
        .select('id, user_id, is_active, revoked_at')
        .eq('user_id', authUser.id)
        .maybeSingle();

      if (!ownErr && ownAdminRow) {
        return Boolean(ownAdminRow.is_active === true && !ownAdminRow.revoked_at);
      }

      if (!ownErr) {
        const { data: anyAdminRows, error: listErr } = await supabase
          .from('admin_users')
          .select('id')
          .limit(1);
        if (!listErr && Array.isArray(anyAdminRows) && anyAdminRows.length > 0) {
          adminTableEnforced = true;
        }
      }
    } catch {
      // Optional in pre-migration environments or minimal test mocks
    }
  }

  if (adminTableEnforced) {
    return false;
  }

  if (authUser.app_metadata?.role === 'admin') {
    return true;
  }

  if (linkedMember?.role === 'admin' && linkedMember?.is_active !== false) {
    return true;
  }

  return false;
}

async function requireAuth(req, res, next) {
  try {
    if (!supabase) {
      return res.status(503).json({ error: 'Database configuration is missing on backend.' });
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    }

    const authClient = supabaseAuthClient || supabase;
    const { data, error } = await authClient.auth.getUser(token);
    if (error) {
      const errMsg = String(error.message || '');
      if (/invalid api key|failed to fetch|fetch failed|enotfound|econnrefused/i.test(errMsg)) {
        console.error('[auth] Supabase upstream configuration/network error:', error.status || 'network');
        return res.status(503).json({
          error: 'Authentication backend is misconfigured or unreachable. Verify SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY.',
        });
      }
      return res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
    }
    if (!data?.user) {
      return res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
    }

    const authUser = data.user;
    const cleanEmail = String(authUser.email || '').trim().toLowerCase();
    const isEmailConfirmed = Boolean(authUser.email_confirmed_at || authUser.confirmed_at);

    let member = null;
    if (authUser.id) {
      const { data: byUidRows, error: byUidErr } = await supabase
        .from('members')
        .select('*')
        .eq('user_id', authUser.id)
        .limit(1);
      if (isPermissionDeniedError(byUidErr)) {
        console.error('[auth] Database permission denied during member lookup. Verify SUPABASE_SERVICE_ROLE_KEY.');
        return res.status(503).json({
          error: 'Payment backend lacks database permissions. Ensure SUPABASE_SERVICE_ROLE_KEY is configured on the server.',
        });
      }
      member = Array.isArray(byUidRows) ? byUidRows[0] || null : byUidRows || null;
    }

    // Only allow fallback matching of a unique unlinked profile when email ownership is verified
    if (!member && cleanEmail && isEmailConfirmed) {
      const { data: fallbackRows, error: fallbackErr } = await supabase
        .from('members')
        .select('*')
        .eq('email', cleanEmail)
        .is('user_id', null)
        .limit(2);

      if (isPermissionDeniedError(fallbackErr)) {
        console.error('[auth] Database permission denied during member fallback lookup. Verify SUPABASE_SERVICE_ROLE_KEY.');
        return res.status(503).json({
          error: 'Payment backend lacks database permissions. Ensure SUPABASE_SERVICE_ROLE_KEY is configured on the server.',
        });
      }

      if (!fallbackErr && Array.isArray(fallbackRows)) {
        if (fallbackRows.length === 1 && !fallbackRows[0].user_id) {
          member = fallbackRows[0];
        } else if (fallbackRows.length > 1) {
          console.warn('[auth] Multiple unlinked member profiles matched verified email; failing closed.');
        }
      }
    }

    const safeMember =
      member &&
      (member.user_id === authUser.id || (!member.user_id && isEmailConfirmed))
        ? member
        : null;

    const isAdmin = await resolveAuthoritativeAdmin(authUser, safeMember);

    req.auth = {
      user: authUser,
      email: cleanEmail,
      isAdmin,
      member: safeMember,
    };

    return next();
  } catch (err) {
    return res.status(500).json({ error: 'Authentication verification failed.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.auth) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (!req.auth.isAdmin) {
    return res.status(403).json({ error: 'Forbidden: Administrator privileges are required.' });
  }
  return next();
}

function canAccessMember(authContext, targetMemberId) {
  if (!authContext) return false;
  if (authContext.isAdmin) return true;
  if (!authContext.member) return false;
  return authContext.member.member_id === targetMemberId;
}

module.exports = {
  requireAuth,
  requireAdmin,
  canAccessMember,
};
