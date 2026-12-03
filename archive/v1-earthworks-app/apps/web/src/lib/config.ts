import { ConfigStore } from "@earthworks/core";

// Bundle /config at build time so the shell can show missing keys offline.
const files = import.meta.glob("../../../../config/**/*.yaml", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const texts = Object.fromEntries(
  Object.entries(files).map(([p, t]) => [p.replace(/^.*\/config\//, "").replace(/\.yaml$/, ""), t]),
);

/** Throws ConfigValidationError at startup if any value lacks a source. */
export const configStore = ConfigStore.fromTexts(texts);
