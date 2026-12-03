// M1 content tests: sources, citations on every statement, the verification gate, and what the rendered pages show.
// Pictures and videos were removed from the site on 2026-12-02 (owner decision). Their schema rules stay and are tested below.
import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";
import { pictureSchema, picturesFileSchema, reviewGateIssues, sourceSchema, statementIssues, statementSchema, stepBaseSchema, stepContentSchema, videoSchema } from "../src/lib/schemas";

const text = (f: string) => readFileSync(f, "utf8");
type Step = { id: string; data: Record<string, any> };
const steps: Step[] = readdirSync("content/guidelines")
  .filter((f) => /\.mdx?$/.test(f))
  .map((f) => ({ id: f.replace(/\.mdx?$/, ""), data: parse(text(`content/guidelines/${f}`).split(/^---\s*$/m)[1] ?? "") as Record<string, any> }))
  .sort((a, b) => a.data.order - b.data.order);
const sources = Object.fromEntries(readdirSync("content/sources").map((f) => [f.replace(".yaml", ""), parse(text(`content/sources/${f}`))]));
const SECTION_IDS = { overview: "sec-overview", tools: "sec-tools", instructions: "sec-instructions", checks: "sec-checks", mistakes: "sec-mistakes" } as const;
type SectionKey = keyof typeof SECTION_IDS;

test.describe("content integrity", () => {
  test("14 steps, orders 1..14, all valid against the step schema", () => {
    expect(steps.map((s) => s.data.order)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    for (const s of steps) {
      const { sources: _ignored, ...rest } = s.data;
      expect(stepBaseSchema.safeParse(rest).success, s.id).toBe(true);
    }
  });

  test("every source file is valid and every citation points at a real source", () => {
    for (const [id, s] of Object.entries(sources)) expect(sourceSchema.safeParse(s).success, id).toBe(true);
    for (const s of steps) for (const c of s.data.sources) {
      expect(sources[c.source], `${s.id} cites unknown source ${c.source}`).toBeDefined();
      expect(c.section?.trim(), `${s.id} citation without section`).toBeTruthy();
      expect(c.note?.trim(), `${s.id} citation without note`).toBeTruthy();
      expect(c.ref, `${s.id}: ${c.section} has no ref label`).toMatch(/^[A-Z][0-9]{1,2}$/);
    }
  });

  test("steps cite only sources that have actually been read (no citing unread documents)", () => {
    for (const s of steps) for (const c of s.data.sources) {
      expect(["partly_read", "read"], `${s.id} cites ${c.source} which is ${sources[c.source].read_status}`).toContain(sources[c.source].read_status);
    }
  });

  test("no step is marked reviewed yet", () => {
    for (const s of steps) expect(s.data.status, s.id).toBe("draft");
  });
});

test.describe("every statement cites a source", () => {
  test("every statement cites a ref that exists in its step, and every listed source is cited by something", () => {
    for (const s of steps) {
      const refs = (s.data.sources as { ref: string }[]).map((x) => x.ref);
      const content = stepContentSchema.parse(s.data.content ?? {});
      expect(statementIssues(content, refs), s.id).toEqual([]);
      const cited = new Set<string>();
      for (const list of Object.values(content)) for (const st of list) { st.cites.forEach((c) => cited.add(c)); st.compare?.forEach((k) => cited.add(k.cite)); }
      for (const r of refs) expect(cited.has(r), `${s.id}: source ${r} is listed but no statement cites it`).toBe(true);
    }
  });

  test("every step is written in detail: all five sections have content (step 14 has no tools)", () => {
    for (const s of steps) {
      const c = stepContentSchema.parse(s.data.content ?? {});
      for (const k of ["overview", "instructions", "checks", "mistakes"] as const) expect(c[k].length, `${s.id}/${k}`).toBeGreaterThanOrEqual(3);
      if (s.id !== "maintenance-and-repair") expect(c.tools.length, `${s.id}/tools`).toBeGreaterThanOrEqual(2);
      expect(c.instructions.length, `${s.id}/instructions`).toBeGreaterThanOrEqual(7);
    }
  });

  test("statements are short and plain: no sentence longer than 60 words", () => {
    for (const s of steps) {
      const c = stepContentSchema.parse(s.data.content ?? {});
      for (const [k, list] of Object.entries(c)) list.forEach((st: { text: string }, i: number) => {
        expect(st.text.trim().split(/\s+/).length, `${s.id}/${k}[${i}]`).toBeLessThanOrEqual(60);
      });
    }
  });

  test("every step that gives two different values shows them side by side with both sources", () => {
    let comparisons = 0;
    for (const s of steps) {
      const c = stepContentSchema.parse(s.data.content ?? {});
      for (const list of Object.values(c)) for (const st of list) if (st.compare) {
        comparisons++;
        const docs = new Set(st.compare.map((k) => (s.data.sources as { ref: string; source: string }[]).find((x) => x.ref === k.cite)?.source));
        expect(docs.size, `${s.id}: comparison must cite two different documents`).toBeGreaterThanOrEqual(2);
      }
    }
    expect(comparisons).toBeGreaterThanOrEqual(7);
  });

  test("every step lists the known gaps and at least the reprint warnings", () => {
    for (const s of steps) {
      expect((s.data.gaps as string[]).length, s.id).toBeGreaterThanOrEqual(2);
      expect((s.data.gaps as string[]).join(" "), s.id).toMatch(/Confirm/);
    }
  });

  test("the maintenance step admits that no maintenance method was found", () => {
    const g = (steps.find((s) => s.id === "maintenance-and-repair")!.data.gaps as string[]).join(" ");
    expect(g).toMatch(/No source located yet/);
  });
});

test.describe("statement schema rules", () => {
  const st = { text: "x", cites: ["N1"] };
  test("a statement with a citation passes", () => expect(statementSchema.safeParse(st).success).toBe(true));
  test("a statement without a citation is rejected", () => expect(statementSchema.safeParse({ text: "x", cites: [] }).success).toBe(false));
  test("a statement with no cites field is rejected", () => expect(statementSchema.safeParse({ text: "x" }).success).toBe(false));
  test("a comparison needs at least two values", () => {
    expect(statementSchema.safeParse({ ...st, compare: [{ cite: "N1", value: "a" }] }).success).toBe(false);
    expect(statementSchema.safeParse({ ...st, compare: [{ cite: "N1", value: "a" }, { cite: "E1", value: "b" }] }).success).toBe(true);
  });
  test("citing an unknown ref is reported", () => {
    const c = stepContentSchema.parse({ instructions: [{ text: "x", cites: ["Z9"] }] });
    expect(statementIssues(c, ["N1"])).toHaveLength(1);
  });
  test("a comparison citing an unknown ref is reported", () => {
    const c = stepContentSchema.parse({ checks: [{ text: "x", cites: ["N1"], compare: [{ cite: "N1", value: "a" }, { cite: "Q1", value: "b" }] }] });
    expect(statementIssues(c, ["N1"])).toHaveLength(1);
  });
  test("duplicate refs in one step are reported", () => expect(statementIssues(stepContentSchema.parse({}), ["N1", "N1"])).toHaveLength(1));
});

test.describe("picture and video rules (kept for when media returns; none are on the site now)", () => {
  const ok = { id: "a-1", caption: "x", type: "photo", status: "published", file: "a.webp", alt: "alt", credit: "Photographer", licence: "CC BY 4.0", source_url: "https://example.org/a", credibility: "Named photographer, published on Wikimedia Commons" };
  test("a complete published picture passes", () => expect(pictureSchema.safeParse(ok).success).toBe(true));
  for (const k of ["file", "alt", "credit", "licence", "source_url", "credibility"]) {
    test(`a published picture without ${k} is rejected`, () => expect(pictureSchema.safeParse({ ...ok, [k]: undefined }).success).toBe(false));
  }
  test("an AI-generated picture is rejected", () => expect(pictureSchema.safeParse({ ...ok, ai_generated: true }).success).toBe(false));
  const v = { id: "a-v1", caption: "x", youtube_id: "knkqnf5rqcw", title: "t", channel: "c", channel_url: "https://www.youtube.com/@c", language: "en", credibility: "note" };
  test("a complete video passes", () => expect(videoSchema.safeParse(v).success).toBe(true));
  test("a bad YouTube id is rejected", () => expect(videoSchema.safeParse({ ...v, youtube_id: "short" }).success).toBe(false));
  test("duplicate picture/video ids are rejected", () => {
    expect(picturesFileSchema.safeParse({ pictures: [{ id: "x-1", caption: "c", type: "photo" }], videos: [{ ...v, id: "x-1" }] }).success).toBe(false);
  });
});

test.describe("verification gate (spec 5.4)", () => {
  const base = { status: "reviewed", reviewers: ["A", "B"], engineer_signoff: { name: "E", date: "2026-12-01" }, gaps: [] as string[] };
  test("two reviewers + engineer + a source passes", () => expect(reviewGateIssues(base, 1)).toEqual([]));
  test("one reviewer fails", () => expect(reviewGateIssues({ ...base, reviewers: ["A"] }, 1)).toHaveLength(1));
  test("the same person twice fails", () => expect(reviewGateIssues({ ...base, reviewers: ["A", " a "] }, 1)).toHaveLength(1));
  test("no engineer sign-off fails", () => expect(reviewGateIssues({ ...base, engineer_signoff: undefined }, 1)).toHaveLength(1));
  test("no source fails", () => expect(reviewGateIssues(base, 0)).toHaveLength(1));
  test("open gaps fail", () => expect(reviewGateIssues({ ...base, gaps: ["x"] }, 1)).toHaveLength(1));
  test("drafts are not gated", () => expect(reviewGateIssues({ ...base, status: "draft", reviewers: [] }, 0)).toEqual([]));
});

test.describe("rendered step pages", () => {
  for (const s of steps) {
    test(`step "${s.id}" shows every written statement with its citations, its sources, its gaps and the draft banner`, async ({ page }) => {
      await page.goto(`/guidelines/${s.id}/`);
      await expect(page.getByTestId("step-purpose")).toContainText(s.data.purpose);
      await expect(page.getByTestId("draft-banner")).toBeVisible();
      const c = stepContentSchema.parse(s.data.content ?? {});
      for (const k of Object.keys(SECTION_IDS) as SectionKey[]) {
        const sec = page.getByTestId(SECTION_IDS[k]);
        if (c[k].length > 0) await expect(sec.getByTestId("statement")).toHaveCount(c[k].length);
        else await expect(sec).toContainText("being written from the sources");
      }
      // every statement shows a citation label that links to the source list
      for (const li of await page.getByTestId("statement").all()) await expect(li.locator("sup a").first()).toBeVisible();
      await expect(page.getByTestId("citation-list").locator("li")).toHaveCount(s.data.sources.length);
      await expect(page.getByTestId("gaps").locator("li")).toHaveCount(s.data.gaps.length);
      const compares = Object.values(c).flat().filter((x) => x.compare).length;
      await expect(page.getByTestId("compare")).toHaveCount(compares);
    });
  }

  test("every compare box names both documents", async ({ page }) => {
    await page.goto("/guidelines/placing-and-ramming-lifts/");
    const cmp = page.getByTestId("compare").first();
    await expect(cmp).toContainText("NMAC 14.7.4");
    await expect(cmp).toContainText("Peru E.080");
  });

  test("the drop-test numbers on step 4 come from the cited annex", async ({ page }) => {
    await page.goto("/guidelines/checking-moisture/");
    await expect(page.getByTestId("sec-instructions")).toContainText("1.10 m");
    await expect(page.getByTestId("sec-instructions")).toContainText("five or more pieces");
  });

  test("needs-check flags are visible where a value is uncertain", async ({ page }) => {
    await page.goto("/guidelines/selecting-and-testing-soil/");
    await expect(page.getByTestId("needs-check").first()).toBeVisible();
  });

  test("structural steps show the engineer line, matching the content files", async ({ page }) => {
    for (const s of steps) {
      await page.goto(`/guidelines/${s.id}/`);
      await expect(page.getByTestId("engineer-line")).toHaveCount(s.data.structural ? 1 : 0);
    }
  });

  test("sources page lists every source with its read status", async ({ page }) => {
    await page.goto("/guidelines/sources/");
    await expect(page.getByTestId("source-list").locator("li")).toHaveCount(Object.keys(sources).length);
    await expect(page.getByTestId("source-list")).toContainText("Not obtained");
    await expect(page.getByTestId("source-list")).toContainText("Partly read");
  });
});
