const { supabase } = require('../config/env');

const DEFAULT_ADMIN_EMAIL = 'jayeandraassociation@gmail.com';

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

    // Lookup member record linked by user_id or case-insensitive email
    const { data: member } = await supabase
      .from('members')
      .select('*')
      .or(`user_id.eq.${authUser.id},email.ilike.${cleanEmail}`)
      .maybeSingle();

    const isAdmin =
      cleanEmail === DEFAULT_ADMIN_EMAIL ||
      member?.role === 'admin' ||
      authUser.user_metadata?.role === 'admin';

    req.auth = {
      user: authUser,
      email: cleanEmail,
      isAdmin,
      member: member || null,
    };

    return next();
  } catch (err) {
    return res.status(500).json({ error: 'Authentication verification failed.' });
  }
}

function canAccessMember(authContext, targetMemberId) {
  if (!authContext) return false;
  if (authContext.isAdmin) return true;
  if (!authContext.member) return false;
  return authContext.member.member_id === targetMemberId;
}

module.exports = {
  requireAuth,
  canAccessMember,
};
