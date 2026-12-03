import i18n from "i18next";
import en from "./locales/en.json";
import sw from "./locales/sw.json";
import so from "./locales/so.json";

export const LANGUAGES = ["en", "so", "sw"] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_NAMES: Record<Language, string> = { en: "English", so: "Soomaali", sw: "Kiswahili" };
export const resources = { en: { translation: en }, so: { translation: so }, sw: { translation: sw } } as const;

export function createI18n(lng: Language = "en") {
  const instance = i18n.createInstance();
  void instance.init({ resources, lng, fallbackLng: "en", interpolation: { escapeValue: false }, initImmediate: false });
  return instance;
}
