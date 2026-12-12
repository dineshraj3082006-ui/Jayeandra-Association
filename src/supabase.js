import { createClient } from '@supabase/supabase-js';

export function cleanEnvValue(raw) {
  let value = String(raw ?? '').trim();
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

export function isValidSupabaseUrl(rawUrl) {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (!parsed.hostname || parsed.hostname.toLowerCase() === 'placeholder.supabase.co') return false;
    return true;
  } catch {
    return false;
  }
}

export const SUPABASE_CONFIG_ERROR =
  'Authentication service is not configured for this deployment. Missing REACT_APP_SUPABASE_URL or REACT_APP_SUPABASE_ANON_KEY.';

const supabaseUrl = cleanEnvValue(process.env.REACT_APP_SUPABASE_URL).replace(/\/+$/, '');
const supabaseAnonKey = cleanEnvValue(process.env.REACT_APP_SUPABASE_ANON_KEY);

export const isSupabaseConfigured = Boolean(
  isValidSupabaseUrl(supabaseUrl) &&
    supabaseAnonKey &&
    supabaseAnonKey !== 'placeholder-anon-key'
);

export function getSupabaseConfigError() {
  return isSupabaseConfigured ? '' : SUPABASE_CONFIG_ERROR;
}

function createConfigError() {
  const err = new Error(SUPABASE_CONFIG_ERROR);
  err.code = 'SUPABASE_NOT_CONFIGURED';
  return err;
}

function createUnconfiguredQueryBuilder() {
  const errResult = () => Promise.resolve({ data: null, error: createConfigError() });
  const builder = {
    select: () => builder,
    insert: () => builder,
    update: () => builder,
    upsert: () => builder,
    delete: () => builder,
    eq: () => builder,
    neq: () => builder,
    is: () => builder,
    in: () => builder,
    ilike: () => builder,
    or: () => builder,
    order: () => builder,
    limit: () => builder,
    maybeSingle: errResult,
    single: errResult,
    then: (resolve, reject) => errResult().then(resolve, reject),
  };
  return builder;
}

function createUnconfiguredSupabaseClient() {
  const noopChannel = {
    on: () => noopChannel,
    subscribe: () => noopChannel,
  };

  return {
    auth: {
      getSession: () => Promise.resolve({ data: { session: null }, error: null }),
      getUser: () => Promise.resolve({ data: { user: null }, error: createConfigError() }),
      refreshSession: () => Promise.resolve({ data: { session: null, user: null }, error: createConfigError() }),
      signInWithPassword: () => Promise.resolve({ data: { user: null, session: null }, error: createConfigError() }),
      signUp: () => Promise.resolve({ data: { user: null, session: null }, error: createConfigError() }),
      signOut: () => Promise.resolve({ error: null }),
      resetPasswordForEmail: () => Promise.resolve({ data: null, error: createConfigError() }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    from: () => createUnconfiguredQueryBuilder(),
    rpc: () => Promise.resolve({ data: null, error: createConfigError() }),
    functions: {
      invoke: () => Promise.resolve({ data: null, error: createConfigError() }),
    },
    channel: () => noopChannel,
    removeChannel: () => {},
  };
}

if (!isSupabaseConfigured) {
  console.error(
    '[Supabase] Missing or invalid REACT_APP_SUPABASE_URL or REACT_APP_SUPABASE_ANON_KEY. Configure public Preview/Production environment variables and rebuild.'
  );
}

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : createUnconfiguredSupabaseClient();

export default supabase;
