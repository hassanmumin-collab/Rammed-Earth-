import { describe, expect, it } from "vitest";
import en from "./locales/en.json";
import sw from "./locales/sw.json";
import so from "./locales/so.json";
import { createI18n } from "./index";

const flat = (o: unknown, p = ""): string[] =>
  Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => (typeof v === "object" && v ? flat(v, `${p}${k}.`) : [`${p}${k}`]));

describe("locales", () => {
  it("so and sw have exactly the keys of en", () => {
    expect(flat(sw).sort()).toEqual(flat(en).sort());
    expect(flat(so).sort()).toEqual(flat(en).sort());
  });
  it("interpolates and switches language", () => {
    expect(createI18n("en").t("config.missing", { key: "a:b" })).toBe("Missing config value: a:b");
    expect(createI18n("sw").t("auth.submit")).toBe("Ingia");
  });
  it("keeps the exact English watermark from the spec", () => {
    expect(en.watermark).toBe("CONCEPT ONLY. NOT FOR CONSTRUCTION UNTIL APPROVED BY A LICENSED ENGINEER.");
  });
});
