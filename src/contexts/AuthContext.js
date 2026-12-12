import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabase';
import { toAppMember } from '../services/memberService';

const AuthContext = createContext(null);

let myRoleRpcUnavailable = false;
let adminUsersTableUnavailable = false;

function isMissingSchemaError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return (
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    code === '42P01' ||
    /Could not find the function|Could not find the table/i.test(msg)
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

const isUuid = (id) =>
  typeof id === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Enrich Supabase Auth user using trusted server/DB state (never trust user_metadata.role)
  const enrichUser = useCallback(async (authUser) => {
    if (!authUser || !authUser.email) return null;
    const cleanEmail = authUser.email.trim().toLowerCase();

    try {
      // 1. Check authoritative server RPC (public.admin_users) first if available.
      //    If deployed, this overrides any stale JWT app_metadata or legacy member.role
      //    so revoked/deactivated admins lose access immediately.
      let isVerifiedAdmin = false;
      let rpcAuthoritative = false;

      if (isUuid(authUser.id)) {
        if (!myRoleRpcUnavailable) {
          try {
            const { data: rpcRole, error: rpcErr } = await supabase.rpc('get_my_role');
            if (!rpcErr && (rpcRole === 'admin' || rpcRole === 'member')) {
              isVerifiedAdmin = rpcRole === 'admin';
              rpcAuthoritative = true;
            } else if (isMissingSchemaError(rpcErr)) {
              myRoleRpcUnavailable = true;
            }
          } catch {
            // RPC optional prior to Phase 1.1 SQL migration
          }
        }

        if (!rpcAuthoritative && !adminUsersTableUnavailable) {
          try {
            const { data: adminRow, error: admErr } = await supabase
              .from('admin_users')
              .select('id, is_active, revoked_at')
              .eq('user_id', authUser.id)
              .maybeSingle();

            if (!admErr && adminRow) {
              isVerifiedAdmin = Boolean(adminRow.is_active && !adminRow.revoked_at);
              rpcAuthoritative = true;
            } else if (isMissingSchemaError(admErr)) {
              adminUsersTableUnavailable = true;
            }
          } catch {
            // Optional prior to Phase 1.1 SQL migration
          }
        }
      }

      if (!rpcAuthoritative) {
        isVerifiedAdmin = authUser.app_metadata?.role === 'admin';
      }

      // 2. Lookup linked member profile (strictly matched by user_id or confirmed unlinked email)
      let member = null;
      const emailConfirmed = Boolean(authUser.email_confirmed_at || authUser.confirmed_at);
      if (isUuid(authUser.id)) {
        const { data: byUid } = await supabase
          .from('members')
          .select('*')
          .eq('user_id', authUser.id)
          .maybeSingle();
        member = byUid || null;

        if (!member && emailConfirmed) {
          const { data: unlinked } = await supabase
            .from('members')
            .select('*')
            .is('user_id', null)
            .eq('email', cleanEmail)
            .maybeSingle();
          member = unlinked || null;
        }
      } else {
        const { data: byEmail } = await supabase
          .from('members')
          .select('*')
          .eq('email', cleanEmail)
          .maybeSingle();
        member = byEmail || null;
      }

      if (
        !rpcAuthoritative &&
        member?.role === 'admin' &&
        member?.is_active !== false &&
        (!member.user_id || member.user_id === authUser.id)
      ) {
        isVerifiedAdmin = true;
      }

      const role = isVerifiedAdmin ? 'admin' : 'member';
      return {
        ...authUser,
        role,
        displayName:
          member?.name ||
          authUser.user_metadata?.display_name ||
          (isVerifiedAdmin ? 'Association Administrator' : cleanEmail.split('@')[0]),
        memberProfile: isVerifiedAdmin ? null : member ? toAppMember(member) : null,
      };
    } catch (err) {
      console.warn('Profile lookup error in AuthContext:', err);
      return {
        ...authUser,
        role: authUser.app_metadata?.role === 'admin' ? 'admin' : 'member',
        displayName: authUser.user_metadata?.display_name || cleanEmail.split('@')[0],
        memberProfile: null,
      };
    }
  }, []);

  // Re-fetch current user profile (used after a member edits My Profile)
  const refreshCurrentUser = useCallback(async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) {
      setCurrentUser(null);
      return null;
    }
    const enriched = await enrichUser(data.user);
    setCurrentUser(enriched);
    return enriched;
  }, [enrichUser]);

  // Universal Login via authoritative Supabase Authentication only
  async function login(email, password) {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      throw new Error('Email and password are required.');
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error || !data?.user) {
      throw error || new Error('Authentication failed.');
    }

    const enriched = await enrichUser(data.user);
    setCurrentUser(enriched);
    return { data: { user: enriched, session: data.session }, error: null };
  }

  // Member Registration (Supabase Auth)
  function registerMember(email, password, displayName) {
    return supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: { display_name: displayName },
      },
    });
  }

  // Logout
  async function logout() {
    setCurrentUser(null);
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('Supabase signOut error in AuthContext:', err);
    }
  }

  useEffect(() => {
    let mounted = true;
    // Clear any stale legacy client admin cache on boot
    try {
      localStorage.removeItem('jayeandra_admin_session');
    } catch {
      // ignore storage errors
    }

    supabase.auth
      .getSession()
      .then(async ({ data: { session }, error }) => {
        if (!mounted) return;
        let activeSession = session;
        const expiresAtMs = activeSession?.expires_at ? Number(activeSession.expires_at) * 1000 : 0;
        const isExpiredOrSoon = Boolean(expiresAtMs && expiresAtMs <= Date.now() + 60 * 1000);

        if (
          !error &&
          activeSession &&
          isExpiredOrSoon &&
          typeof supabase.auth.refreshSession === 'function'
        ) {
          const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
          if (refreshErr || !refreshed?.session?.user) {
            activeSession = null;
          } else {
            activeSession = refreshed.session;
          }
        }

        if (error || !activeSession?.user) {
          setCurrentUser(null);
          setLoading(false);
          return;
        }
        const enriched = await enrichUser(activeSession.user);
        if (mounted) {
          setCurrentUser(enriched);
          setLoading(false);
        }
      })
      .catch(() => {
        if (mounted) {
          setCurrentUser(null);
          setLoading(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        setCurrentUser(null);
        setLoading(false);
        return;
      }
      const enriched = await enrichUser(session.user);
      if (mounted) {
        setCurrentUser(enriched);
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [enrichUser]);

  const isAuthenticated = Boolean(currentUser);
  const isAdmin = Boolean(currentUser && currentUser.role === 'admin');
  const isMember = Boolean(currentUser && !isAdmin);

  const value = {
    currentUser,
    loading,
    isAuthenticated,
    isAdmin,
    isMember,
    login,
    registerMember,
    logout,
    refreshCurrentUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
