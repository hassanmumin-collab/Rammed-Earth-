import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { homePathForRole } from "@earthworks/core";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { Button } from "@/components/ui/button";
import { StatusBar } from "../components/StatusBar";

export function Login() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);
  if (profile) return <Navigate to={homePathForRole(profile.role)} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await supabase?.auth.signInWithPassword({ email, password });
    setError(!res || !!res.error);
  };
  const input = "mt-1 block min-h-12 w-full rounded border-2 border-charcoal bg-white px-3";
  return (
    <div className="mx-auto max-w-sm p-6">
      <div className="mb-6 flex justify-end"><StatusBar /></div>
      <h1 className="text-2xl font-bold text-terracotta">{t("app.name")}</h1>
      <p className="mb-6">{t("app.tagline")}</p>
      {!supabase && <p className="mb-4 rounded bg-ochre/30 p-3">{t("setup.noSupabase")}</p>}
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <label className="block">{t("auth.email")}<input className={input} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block">{t("auth.password")}<input className={input} type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p role="alert" className="font-semibold text-terracotta">{t("auth.error")}</p>}
        <Button type="submit" className="min-h-16 w-full text-lg" disabled={!supabase}>{t("auth.submit")}</Button>
      </form>
    </div>
  );
}
