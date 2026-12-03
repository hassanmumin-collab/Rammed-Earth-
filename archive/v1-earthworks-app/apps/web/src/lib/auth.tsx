import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ProfileSchema, type Profile } from "@earthworks/core";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

interface AuthState { session: Session | null; profile: Profile | null; loading: boolean; signOut: () => Promise<void> }
const Ctx = createContext<AuthState>({ session: null, profile: null, loading: true, signOut: async () => {} });
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(!!supabase);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setLoading(false); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); if (!s) { setProfile(null); setLoading(false); } });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !session) return;
    void supabase.from("profiles").select("id, full_name, role, language").eq("id", session.user.id).single()
      .then(({ data }) => { const p = ProfileSchema.safeParse(data); setProfile(p.success ? p.data : null); setLoading(false); });
  }, [session]);

  const signOut = async () => { await supabase?.auth.signOut(); };
  return <Ctx.Provider value={{ session, profile, loading, signOut }}>{children}</Ctx.Provider>;
}
