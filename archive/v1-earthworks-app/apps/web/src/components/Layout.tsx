import { NavLink, Outlet } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { canAccess } from "@earthworks/core";
import { useAuth } from "../lib/auth";
import { ROUTES } from "../routes";
import { StatusBar } from "./StatusBar";
import { Button } from "@/components/ui/button";

export function Layout() {
  const { t } = useTranslation();
  const { profile, signOut } = useAuth();
  if (!profile) return null;
  return (
    <div className="min-h-screen">
      <header className="flex flex-wrap items-center justify-between gap-3 bg-charcoal px-4 py-3 text-sand">
        <div className="font-bold">{t("app.name")} <span className="ml-2 font-normal opacity-80">{t(`role.${profile.role}`)}</span></div>
        <nav className="flex gap-4">
          {ROUTES.filter((r) => canAccess(profile.role, r.area)).map((r) => (
            <NavLink key={r.path} to={r.path} end className={({ isActive }) => (isActive ? "underline" : "")}>{t(r.navKey)}</NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <StatusBar />
          <Button variant="outline" className="min-h-12 border-sand bg-transparent px-5 text-base text-sand hover:bg-sand/10 hover:text-sand" onClick={() => void signOut()}>{t("auth.signOut")}</Button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-6"><Outlet /></main>
      <footer className="px-6 pb-6 text-xs opacity-70">{t("watermark")}</footer>
    </div>
  );
}
