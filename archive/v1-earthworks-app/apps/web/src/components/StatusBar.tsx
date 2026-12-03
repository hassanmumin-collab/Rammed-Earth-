import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LANGUAGES, LANGUAGE_NAMES, type Language } from "@earthworks/i18n";

export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}

/** Sync status icon + language switch, shown on every screen (spec 7.4). Sync queue arrives in M2. */
export function StatusBar() {
  const { t, i18n } = useTranslation();
  const online = useOnline();
  return (
    <div className="flex items-center gap-3">
      <span role="status" className={`rounded-full px-3 py-1 text-sm font-semibold ${online ? "bg-green-800 text-white" : "bg-charcoal text-white"}`}>
        {online ? t("status.online") : t("status.offline")}
      </span>
      <label className="sr-only" htmlFor="lang">{t("common.language")}</label>
      <select id="lang" className="min-h-10 rounded border-2 border-charcoal bg-white px-2" value={i18n.language}
        onChange={(e) => void i18n.changeLanguage(e.target.value as Language)}>
        {LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_NAMES[l]}</option>)}
      </select>
    </div>
  );
}
