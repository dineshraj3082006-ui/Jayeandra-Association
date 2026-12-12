import { getAdminSupabase } from './paymentDb.ts';
import { timingSafeEqualHex } from './razorpayCrypto.ts';

export interface AuthContext {
  user: Record<string, any>;
  member: Record<string, any> | null;
  isAdmin: boolean;
}

export async function requireAuthenticatedUser(
  req: Request
): Promise<{ auth: AuthContext | null; errorStatus?: number; errorMessage?: string }> {
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token) {
    return { auth: null, errorStatus: 401, errorMessage: 'Missing Authorization Bearer token.' };
  }

  const supabase = getAdminSupabase();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    return { auth: null, errorStatus: 401, errorMessage: 'Invalid or expired session token.' };
  }

  const authUser = data.user;
  const cleanEmail = String(authUser.email || '').trim().toLowerCase();

  const { data: member } = await supabase
    .from('members')
    .select('*')
    .or(`user_id.eq.${authUser.id},email.ilike.${cleanEmail}`)
    .maybeSingle();

  const linkedMember =
    member && (!member.user_id || member.user_id === authUser.id) ? member : null;

  // Authoritative admin verification: admin_users revocation overrides stale app_metadata/member.role
  let isAdmin = false;
  let adminTableEnforced = false;

  try {
    const { data: adminRow, error: admErr } = await supabase
      .from('admin_users')
      .select('id, user_id, is_active, revoked_at')
      .eq('user_id', authUser.id)
      .maybeSingle();

    if (!admErr && adminRow) {
      isAdmin = Boolean(adminRow.is_active === true && !adminRow.revoked_at);
      adminTableEnforced = true;
    } else if (!admErr) {
      const { data: anyAdminRows, error: listErr } = await supabase
        .from('admin_users')
        .select('id')
        .limit(1);
      if (!listErr && Array.isArray(anyAdminRows) && anyAdminRows.length > 0) {
        adminTableEnforced = true;
      }
    }
  } catch {
    // Optional pre-migration
  }

  if (!adminTableEnforced) {
    isAdmin =
      authUser.app_metadata?.role === 'admin' ||
      Boolean(linkedMember?.role === 'admin' && linkedMember?.is_active !== false);
  }

  return {
    auth: {
      user: authUser,
      member: linkedMember,
      isAdmin,
    },
  };
}

export function isAuthorizedInternalOrAdmin(req: Request): boolean {
  const serviceKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
  const cronSecret = (Deno.env.get('CRON_SECRET') || '').trim();
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerCron = (req.headers.get('x-cron-secret') || '').trim();

  if (serviceKey && bearer && timingSafeEqualHex(bearer, serviceKey)) {
    return true;
  }
  if (cronSecret && headerCron && timingSafeEqualHex(headerCron, cronSecret)) {
    return true;
  }
  return false;
}
