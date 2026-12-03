import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Null when .env is not set up, so the shell still loads (offline-capable). */
export const supabase: SupabaseClient | null = url && key && key !== "replace-me" ? createClient(url, key) : null;
