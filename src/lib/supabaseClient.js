import { createClient } from "@supabase/supabase-js";

const STORAGE_KEY = 'wms-auth'; // Unique key to avoid conflicts

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce', // More secure and better iOS compatibility
      storageKey: STORAGE_KEY,
    },
  }
);

// Debug: Log auth state changes
supabase.auth.onAuthStateChange((event, session) => {
  console.log('[Auth]', event, session ? 'session exists' : 'no session');
});

window.supabase = supabase;

/**
 * Signs out on this device only: several people can use one account. If this account was already signed out on another device, Supabase gives an
 * error and keeps the old key, and the sign-in page would let the user straight back in.
 */
export async function signOut() {
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) localStorage.removeItem(STORAGE_KEY);
}

/**
 * Fetch ALL rows from a Supabase query, bypassing the default 1,000-row limit.
 * Automatically paginates in batches of 1,000.
 *
 * @param {() => object} queryFn – a function that returns a fresh Supabase query builder
 * @param {{orderBy?: string}} [opts] – unique column used as the final sort tiebreaker (default "id")
 * @returns {Promise<{data: any[], error: any}>}
 *
 * Usage:
 *   const { data, error } = await fetchAll(() =>
 *     supabase.from("products").select("id, name").order("name")
 *   );
 */
export async function fetchAll(queryFn, { orderBy = "id" } = {}) {
  const PAGE = 1000;
  let allData = [];
  let from = 0;

  while (true) {
    // Pages are separate requests; without a unique sort, rows updated between
    // requests shift position and get skipped or duplicated.
    const { data, error } = await queryFn()
      .order(orderBy, { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) return { data: null, error };
    allData = allData.concat(data || []);
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }

  return { data: allData, error: null };
}
