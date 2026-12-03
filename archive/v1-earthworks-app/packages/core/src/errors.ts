/** Thrown when a calculation needs a config value that is absent or null. The UI shows `key`. */
export class MissingConfigError extends Error {
  readonly key: string;
  readonly todo: string | undefined;
  constructor(key: string, todo?: string) {
    super(`Missing config value "${key}"${todo ? ` (TODO: ${todo})` : ""}. Ask the Engineer/Admin to supply it with a source citation.`);
    this.name = "MissingConfigError";
    this.key = key;
    this.todo = todo;
  }
}

export interface ConfigIssue {
  file: string;
  key: string | null;
  message: string;
}

/** Thrown when a config file breaks the schema (for example a value without a source). */
export class ConfigValidationError extends Error {
  readonly issues: ConfigIssue[];
  constructor(issues: ConfigIssue[]) {
    super(`Invalid config:\n${issues.map((i) => `  ${i.file}${i.key ? ` [${i.key}]` : ""}: ${i.message}`).join("\n")}`);
    this.name = "ConfigValidationError";
    this.issues = issues;
  }
}
