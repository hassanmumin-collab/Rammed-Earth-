# Pictures and videos, removed from the site on 2026-12-02

The owner asked to leave out all pictures and videos for now and to concentrate on detailed text.
Nothing is deleted. To restore: move `content-images` back to `content/images`, `step-images` to
`src/assets/step-images`, `VideoEmbed.astro` to `src/components`, re-add the `pictures` collection in
`src/content.config.ts`, and put the picture and video sections back into `src/pages/guidelines/[slug].astro`.
The picture and video rules (schemas) stay in `src/lib/schemas.ts` with their tests.
Contents: 5 Wikimedia Commons photos with credit/licence/credibility records, 7 YouTube video records,
and `picture-candidates.md` (candidate list from the first search).
