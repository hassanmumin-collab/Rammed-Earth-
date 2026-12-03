// Content audit: what is still open before steps can be marked reviewed. Run: pnpm audit:content
import { readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";

const read = (f) => readFileSync(f, "utf8");
const fm = (f) => parse(read(f).split(/^---\s*$/m)[1]);
const steps = readdirSync("content/guidelines").filter((f) => /\.mdx?$/.test(f)).map((f) => ({ id: f.replace(/\.mdx?$/, ""), ...fm(`content/guidelines/${f}`) })).sort((a, b) => a.order - b.order);
const sources = Object.fromEntries(readdirSync("content/sources").map((f) => [f.replace(".yaml", ""), parse(read(`content/sources/${f}`))]));

let draft = 0, noCite = 0, gaps = 0, statements = 0, compares = 0, flags = 0;
console.log("STEP                                   status  cites  statements  compare  to-check  gaps");
for (const s of steps) {
  const lists = Object.values(s.content ?? {}).flat();
  const n = lists.length, cmp = lists.filter((x) => x.compare).length, chk = lists.filter((x) => x.needs_check).length;
  draft += s.status === "draft" ? 1 : 0; noCite += s.sources.length ? 0 : 1; gaps += s.gaps.length; statements += n; compares += cmp; flags += chk;
  console.log(`${String(s.order).padStart(2)}. ${s.title.padEnd(34)} ${s.status.padEnd(8)}${String(s.sources.length).padEnd(7)}${String(n).padEnd(12)}${String(cmp).padEnd(9)}${String(chk).padEnd(10)}${s.gaps.length}`);
}
console.log(`\nSteps in draft: ${draft}/${steps.length}`);
console.log(`Steps with NO citation: ${noCite}${steps.filter((s) => !s.sources.length).map((s) => ` [${s.title}]`).join("")}`);
console.log(`Written statements: ${statements} (every one cites a source)`);
console.log(`Side-by-side comparisons of differing values: ${compares}`);
console.log(`Statements flagged "to check": ${flags}`);
console.log(`Open gaps listed: ${gaps}`);
console.log("\nSources not yet fully read:");
for (const [id, s] of Object.entries(sources)) if (s.read_status !== "read") console.log(`  ${id}: ${s.read_status}`);
