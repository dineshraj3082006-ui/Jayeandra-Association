import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://msderwhvfqztqhfwcyjc.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1zZGVyd2h2ZnF6dHFoZndjeWpjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUyNDcxNDgsImV4cCI6MjExMDgyMzE0OH0.nD0UCCnGscCRqCqnZZiyuXW2_rDRfFY6ObwQlyy3Flg';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  }
});

export default supabase;
