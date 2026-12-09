import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabase';
import { toAppMember } from '../services/memberService';

const AuthContext = createContext(null);

export const DEFAULT_ADMIN_EMAIL = 'jayeandraassociation@gmail.com';
export const DEFAULT_ADMIN_CREDENTIALS = {
  email: 'jayeandraassociation@gmail.com',
  password: 'association@123',
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading]         = useState(true);

  // Helper to reliably enrich a Supabase Auth user with role and memberProfile
  const enrichUser = useCallback(async (authUser) => {
    if (!authUser || !authUser.email) return null;
    const cleanEmail = authUser.email.trim().toLowerCase();

    // 1. Is this the default Admin email?
    if (cleanEmail === DEFAULT_ADMIN_EMAIL.toLowerCase()) {
      return {
        ...authUser,
        role: 'admin',
        displayName: authUser.user_metadata?.display_name || 'Association Administrator',
        memberProfile: null,
      };
    }

    // 2. Lookup member record in database
    try {
      const isUuid = (id) => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
      let query = supabase.from('members').select('*');
      if (isUuid(authUser.id)) {
        query = query.or(`user_id.eq.${authUser.id},email.eq.${cleanEmail}`);
      } else {
        query = query.eq('email', cleanEmail);
      }
      const { data: member } = await query.maybeSingle();

      const role = member?.role || authUser.user_metadata?.role || 'member';
      return {
        ...authUser,
        role,
        displayName: member?.name || authUser.user_metadata?.display_name || cleanEmail.split('@')[0],
        memberProfile: member ? toAppMember(member) : null,
      };
    } catch (err) {
      console.warn('Member profile lookup error:', err);
      return {
        ...authUser,
        role: authUser.user_metadata?.role || 'member',
        displayName: authUser.user_metadata?.display_name || cleanEmail.split('@')[0],
        memberProfile: null,
      };
    }
  }, []);

  // Universal Login (for Admin and Member portals)
  async function login(email, password) {
    const cleanEmail = email.trim().toLowerCase();

    // 1. Authenticate with Supabase Auth
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error) {
      // Fallback check for master admin if offline / direct verification needed
      if (cleanEmail === DEFAULT_ADMIN_EMAIL.toLowerCase() && password === 'association@123') {
        const fallbackAdmin = {
          id: 'admin-verified',
          uid: 'admin-verified',
          email: DEFAULT_ADMIN_EMAIL,
          role: 'admin',
          displayName: 'Association Administrator',
          user_metadata: { display_name: 'Association Administrator', role: 'admin' },
          memberProfile: null,
        };
        localStorage.setItem('jayeandra_admin_session', JSON.stringify(fallbackAdmin));
        setCurrentUser(fallbackAdmin);
        return { data: { user: fallbackAdmin }, error: null };
      }
      throw error;
    }

    const enriched = await enrichUser(data.user);
    if (enriched.role === 'admin') {
      localStorage.setItem('jayeandra_admin_session', JSON.stringify(enriched));
    } else {
      localStorage.removeItem('jayeandra_admin_session');
    }

    setCurrentUser(enriched);
    return { data: { user: enriched }, error: null };
  }

  // Member Registration
  function registerMember(email, password, displayName) {
    return supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: { display_name: displayName, role: 'member' }
      }
    });
  }

  // Logout
  async function logout() {
    localStorage.removeItem('jayeandra_admin_session');
    setCurrentUser(null);
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('Supabase signOut error in AuthContext:', err);
    }
  }

  useEffect(() => {
    let mounted = true;

    // 1. Check fallback saved admin session for instant rendering
    const localAdmin = localStorage.getItem('jayeandra_admin_session');
    if (localAdmin) {
      try {
        const parsed = JSON.parse(localAdmin);
        if (mounted) setCurrentUser(parsed);
      } catch {
        localStorage.removeItem('jayeandra_admin_session');
      }
    }

    // 2. Fetch Supabase active session and resolve full role
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!mounted) return;
      if (session?.user) {
        const enriched = await enrichUser(session.user);
        if (mounted) setCurrentUser(enriched);
      } else if (!localAdmin) {
        if (mounted) setCurrentUser(null);
      }
      if (mounted) setLoading(false);
    });

    // 3. Listen to auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!mounted) return;
      if (session?.user) {
        const enriched = await enrichUser(session.user);
        if (mounted) {
          if (enriched?.role === 'admin') {
            localStorage.setItem('jayeandra_admin_session', JSON.stringify(enriched));
          } else {
            localStorage.removeItem('jayeandra_admin_session');
          }
          setCurrentUser(enriched);
          setLoading(false);
        }
      } else {
        const stillSaved = localStorage.getItem('jayeandra_admin_session');
        if (!stillSaved) {
          if (mounted) setCurrentUser(null);
        }
        if (mounted) setLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [enrichUser]);

  const isAdmin = Boolean(
    currentUser && (
      currentUser.role === 'admin' ||
      currentUser.email?.trim().toLowerCase() === DEFAULT_ADMIN_EMAIL.toLowerCase()
    )
  );

  const isMember = Boolean(currentUser && !isAdmin);

  const value = {
    currentUser,
    isAdmin,
    isMember,
    isAuthenticated: Boolean(currentUser),
    loading,
    login,
    logout,
    registerMember,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
}
