# Changelog

## M0 Scaffolding (2026-12-02)
- pnpm monorepo, strict TypeScript, Vitest.
- `@earthworks/core`: roles, statuses, zod schemas, `MissingConfigError`, config loader that rejects values without a source.
- `/config`: versioned YAML skeletons (standards template, program, costs, carbon, units). All values null with TODOs.
- `@earthworks/i18n`: en/so/sw shell strings (so/sw unreviewed, see locales/REVIEW.md).
- `apps/web`: React + Vite + Tailwind PWA shell, Supabase auth, role-based routing, online/offline badge, language switch, Admin list of missing config.
- `supabase/migrations`: profiles, projects, audit_log, RLS, engineer-only approval trigger.
- Engine packages are empty placeholders for later milestones.
