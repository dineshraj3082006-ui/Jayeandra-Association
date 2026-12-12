const { supabase } = require('../config/env');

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

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
    }

    const authUser = data.user;
    const cleanEmail = (authUser.email || '').trim().toLowerCase();

    const { data: member } = await supabase
      .from('members')
      .select('*')
      .or(`user_id.eq.${authUser.id},email.ilike.${cleanEmail}`)
      .maybeSingle();

    const safeMember =
      member && (!member.user_id || member.user_id === authUser.id)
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
