import { describe, expect, it } from "vitest";
import { resolve } from "node:path";
import { ConfigStore, parseConfigFile } from "./loader";
import { loadConfigDir } from "./node";
import { ConfigValidationError, MissingConfigError } from "../errors";

const good = `
config_version: 1.0.0
values:
  a.b:
    value: 2.5
    unit: m
    source: "Test Standard clause 4.1"
    reviewed_by: Eng
    reviewed_on: 2026-01-02
`;

const withSource = (extra: string) => `
config_version: 1.0.0
values:
  k.x:
${extra}
`;

describe("config loader source validation", () => {
  it("accepts a value with a source", () => {
    const f = parseConfigFile("t", good);
    expect(f.values["a.b"]?.value).toBe(2.5);
  });

  it("rejects a non-null value without a source", () => {
    const text = withSource(`    value: 3\n    unit: m\n    source: null\n    reviewed_by: null\n    reviewed_on: null`);
    expect(() => parseConfigFile("t", text)).toThrow(ConfigValidationError);
    try { parseConfigFile("t", text); } catch (e) {
      expect((e as ConfigValidationError).issues[0]).toMatchObject({ file: "t", key: "k.x" });
      expect((e as Error).message).toMatch(/no source/);
    }
  });

  it("rejects a blank source", () => {
    const text = withSource(`    value: 3\n    unit: m\n    source: "  "\n    reviewed_by: null\n    reviewed_on: null`);
    expect(() => parseConfigFile("t", text)).toThrow(/no source/);
  });

  it("rejects a null value without a TODO", () => {
    const text = withSource(`    value: null\n    unit: m\n    source: null\n    reviewed_by: null\n    reviewed_on: null`);
    expect(() => parseConfigFile("t", text)).toThrow(/TODO/);
  });

  it("rejects a missing unit, bad date, unknown field and bad version", () => {
    expect(() => parseConfigFile("t", withSource(`    value: null\n    source: null\n    reviewed_by: null\n    reviewed_on: null\n    todo: x`))).toThrow(ConfigValidationError);
    expect(() => parseConfigFile("t", good.replace("2026-01-02", "02/01/2026"))).toThrow(/YYYY-MM-DD/);
    expect(() => parseConfigFile("t", good.replace("reviewed_by: Eng", "reviewed_by: Eng\n    extra: 1"))).toThrow(ConfigValidationError);
    expect(() => parseConfigFile("t", good.replace("1.0.0", "1.0"))).toThrow(/MAJOR/);
  });

  it("reports malformed YAML as a validation error", () => {
    expect(() => parseConfigFile("t", "values: [unclosed")).toThrow(ConfigValidationError);
  });

  it("collects issues from all files", () => {
    const bad = withSource(`    value: 3\n    unit: m\n    source: null\n    reviewed_by: null\n    reviewed_on: null`);
    try { ConfigStore.fromTexts({ one: bad, two: bad }); expect.unreachable(); } catch (e) {
      expect((e as ConfigValidationError).issues.map((i) => i.file).sort()).toEqual(["one", "two"]);
    }
  });
});

describe("ConfigStore", () => {
  const nullEntry = `
config_version: 1.0.0
values:
  m.n:
    value: null
    unit: kg
    source: null
    reviewed_by: null
    reviewed_on: null
    todo: "need value"
`;
  const store = ConfigStore.fromTexts({ good, nullEntry });

  it("returns values and provenance", () => {
    expect(store.getNumber("good:a.b")).toBe(2.5);
    expect(store.entry("good:a.b").source).toBe("Test Standard clause 4.1");
    expect(store.version).toBe("1.0.0");
  });

  it("throws MissingConfigError for null values, naming the key", () => {
    expect(() => store.get("nullEntry:m.n")).toThrow(MissingConfigError);
    try { store.get("nullEntry:m.n"); } catch (e) { expect((e as MissingConfigError).key).toBe("nullEntry:m.n"); expect((e as Error).message).toMatch(/need value/); }
  });

  it("throws MissingConfigError for unknown keys and files", () => {
    expect(() => store.get("good:nope")).toThrow(MissingConfigError);
    expect(() => store.get("nofile:a.b")).toThrow(MissingConfigError);
  });

  it("rejects a malformed reference and non-numeric getNumber", () => {
    expect(() => store.get("noColon")).toThrow(/file:dotted.key/);
    const s = ConfigStore.fromTexts({ t: good.replace("2.5", "hello") });
    expect(() => s.getNumber("t:a.b")).toThrow(TypeError);
  });

  it("lists missing and unreviewed keys", () => {
    expect(store.listMissing()).toEqual([{ ref: "nullEntry:m.n", todo: "need value" }]);
    expect(store.listUnreviewed()).toEqual([]);
    const s = ConfigStore.fromTexts({ t: good.replace("reviewed_by: Eng", "reviewed_by: null") });
    expect(s.listUnreviewed()).toEqual(["t:a.b"]);
  });

  it("refuses files with different config_versions", () => {
    expect(() => ConfigStore.fromTexts({ a: good, b: good.replace("1.0.0", "1.1.0") })).toThrow(/disagree/);
  });
});

describe("repository /config", () => {
  it("loads and validates, and every value is still an open TODO", () => {
    const store = loadConfigDir(resolve(__dirname, "../../../../config"));
    expect(store.version).toBe("0.1.0");
    expect(store.listMissing().length).toBeGreaterThan(30);
    expect(() => store.get("program:hall.area_per_pax.theatre")).toThrow(MissingConfigError);
  });
});
