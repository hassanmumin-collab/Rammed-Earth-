import { parse } from "yaml";
import { ConfigFileSchema, type ConfigFile, type ConfigValue } from "./schema";
import { ConfigValidationError, MissingConfigError, type ConfigIssue } from "../errors";

/** Parse and validate one config file's text. `name` is its path under /config without extension, e.g. "standards/nzs4297". */
export function parseConfigFile(name: string, text: string): ConfigFile {
  let raw: unknown;
  try {
    raw = parse(text);
  } catch (e) {
    throw new ConfigValidationError([{ file: name, key: null, message: `YAML parse error: ${(e as Error).message}` }]);
  }
  const result = ConfigFileSchema.safeParse(raw);
  if (result.success) return result.data;
  const issues: ConfigIssue[] = result.error.issues.map((i) => {
    const p = i.path.map(String);
    const key = p[0] === "values" && p[1] ? p[1] : null;
    const rest = p.slice(key ? 2 : 0).join(".");
    return { file: name, key, message: rest ? `${rest}: ${i.message}` : i.message };
  });
  throw new ConfigValidationError(issues);
}

/**
 * Read access to validated config. Keys are addressed as "<file>:<dotted.key>",
 * e.g. "program:hall.area_per_pax.theatre" or "standards/nzs4297:wall.max_height_thickness_ratio".
 */
export class ConfigStore {
  readonly version: string;
  private readonly files: ReadonlyMap<string, ConfigFile>;

  constructor(files: Record<string, ConfigFile>) {
    const versions = new Set(Object.values(files).map((f) => f.config_version));
    if (versions.size > 1) {
      throw new ConfigValidationError([{ file: "*", key: null, message: `config files disagree on config_version: ${[...versions].join(", ")}` }]);
    }
    this.version = [...versions][0] ?? "0.0.0";
    this.files = new Map(Object.entries(files));
  }

  static fromTexts(texts: Record<string, string>): ConfigStore {
    const issues: ConfigIssue[] = [];
    const files: Record<string, ConfigFile> = {};
    for (const [name, text] of Object.entries(texts)) {
      try {
        files[name] = parseConfigFile(name, text);
      } catch (e) {
        if (e instanceof ConfigValidationError) issues.push(...e.issues);
        else throw e;
      }
    }
    if (issues.length) throw new ConfigValidationError(issues);
    return new ConfigStore(files);
  }

  private lookup(ref: string): ConfigValue | undefined {
    const i = ref.indexOf(":");
    if (i < 0) throw new Error(`Config reference "${ref}" must look like "file:dotted.key"`);
    return this.files.get(ref.slice(0, i))?.values[ref.slice(i + 1)];
  }

  /** Full entry (value, unit, source...) for hover provenance. Throws MissingConfigError if absent or null. */
  entry(ref: string): ConfigValue {
    const e = this.lookup(ref);
    if (!e || e.value === null) throw new MissingConfigError(ref, e?.todo);
    return e;
  }

  /** The value itself. Throws MissingConfigError if absent or null. */
  get<T = unknown>(ref: string): T {
    return this.entry(ref).value as T;
  }

  /** Numeric value; throws MissingConfigError if missing, TypeError if not a finite number. */
  getNumber(ref: string): number {
    const v = this.get(ref);
    if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`Config value "${ref}" is not a finite number`);
    return v;
  }

  /** Every key still null, for the Admin screen. */
  listMissing(): { ref: string; todo: string | undefined }[] {
    const out: { ref: string; todo: string | undefined }[] = [];
    for (const [file, f] of this.files) {
      for (const [key, v] of Object.entries(f.values)) if (v.value === null) out.push({ ref: `${file}:${key}`, todo: v.todo });
    }
    return out;
  }

  /** Keys that have a value but no reviewer yet. */
  listUnreviewed(): string[] {
    const out: string[] = [];
    for (const [file, f] of this.files) {
      for (const [key, v] of Object.entries(f.values)) if (v.value !== null && (!v.reviewed_by || !v.reviewed_on)) out.push(`${file}:${key}`);
    }
    return out;
  }
}
