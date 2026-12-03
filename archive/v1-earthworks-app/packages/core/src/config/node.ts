import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { ConfigStore } from "./loader";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".yaml") ? [p] : [];
  });
}

/** Node-only: load and validate every .yaml under a config directory. Throws ConfigValidationError listing all problems. */
export function loadConfigDir(dir: string): ConfigStore {
  const texts: Record<string, string> = {};
  for (const p of walk(dir)) {
    const name = relative(dir, p).split(sep).join("/").replace(/\.yaml$/, "");
    texts[name] = readFileSync(p, "utf8");
  }
  return ConfigStore.fromTexts(texts);
}
