# M0 close-out

## A. Link the hosted Supabase project and push migrations (you run these)
I cannot run these for you: they need your Supabase login and database password. Do not paste either into chat.

1. Get the **project ref**: Supabase dashboard > Project Settings > General > "Reference ID" (also the `xxxx` in `https://xxxx.supabase.co`).
2. In the repo root:
   ```
   pnpm install
   pnpm exec supabase login                      # opens a browser, creates an access token
   pnpm exec supabase link --project-ref <ref>   # asks for the database password you set when creating the project
   pnpm exec supabase db push --dry-run          # lists the 2 migrations it would apply
   pnpm exec supabase db push                    # applies them
   ```
3. If `db push` errors, copy the error text to me (it contains no secrets) and I will fix the migration. Do not edit an already-pushed migration; I will add a new one.
4. Dashboard > Authentication:
   - Providers: Email enabled. Settings: turn **off** "Allow new users to sign up" (`config.toml` only governs local).
   - Users > Add user: create yourself (and one test user per role if you want).
5. Make yourself Admin: Dashboard > SQL Editor:
   ```sql
   update public.profiles set role = 'admin' where id = '<your user id from Authentication > Users>';
   ```
   (Works from the SQL Editor because it has no `auth.uid()`; from the app only an Admin can change roles.)
6. Copy `.env.example` to `.env` at the repo root. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project Settings > API > anon public key). Never use the service-role key in `VITE_` variables.

## B. Database tests
`supabase/tests/m0_access.test.sql` (pgTAP, 22 assertions). Run locally:
```
# install Docker Desktop first
pnpm db:start
pnpm db:test
```
`supabase test db --linked` can also run against the hosted DB (everything is in a rolled-back transaction), but prefer a local DB.

"The config loader rejects values without a source" is application code, not SQL, so pgTAP cannot test it. It is covered by Vitest: `packages/core/src/config/loader.test.ts` (run `pnpm test`).

## C. Android install and offline checklist
PWAs only install and cache on HTTPS or `localhost`. A plain `http://192.168.x.x` LAN address will NOT work. Pick one:

**Option 1: USB port forwarding (no hosting needed)**
1. On the PC: `pnpm build` then `pnpm preview` (serves on port 4173).
2. Phone: Settings > About phone > tap Build number 7 times; Developer options > enable USB debugging. Connect by USB, accept the prompt.
3. PC Chrome: open `chrome://inspect/#devices`, tick "Discover USB devices", click **Port forwarding**, add `4173` -> `localhost:4173`, enable.
4. Phone Chrome: open `http://localhost:4173`.

**Option 2: HTTPS host** (Netlify, Cloudflare Pages, Vercel): deploy `apps/web/dist` and set the two `VITE_` variables in the host. Open the https URL on the phone.

**Then, on the phone (Chrome):**
1. [ ] Page loads and shows the login screen with the EarthWorks name.
2. [ ] Menu (three dots) shows **Install app** (or "Add to Home screen"). Install it.
3. [ ] An EarthWorks icon (terracotta/ochre stripes) is on the home screen. Open it: it opens full screen, no browser bar.
4. [ ] Sign in with your Admin user. You see Home / Projects / Approvals / Admin in the header.
5. [ ] Open **Admin**: you see a list of missing config values (about 50) and `config_version 0.1.0`.
6. [ ] Switch language to Soomaali, then Kiswahili: labels change. Switch back.
7. [ ] Close the app fully (swipe away from recent apps). Turn on **airplane mode** (confirm Wi-Fi and data are off).
8. [ ] Open the app from the home-screen icon. It must start (not a Chrome "No internet" dinosaur page).
9. [ ] Badge says **Offline**. Navigate Home / Admin: pages still work.
10. [ ] If you were signed in before, you are still signed in. (Signing in fresh while offline is expected to fail: it needs the server.)
11. [ ] Turn airplane mode off: badge returns to **Online**.
12. [ ] Role routing: sign in as a Foreman test user. You land on "Today's tasks" and cannot open Admin or Approvals (typing /admin in the address bar redirects back).

Report: pass or fail for each numbered step, the phone model and Android and Chrome versions, and a screenshot of any failure.

## D. M0 acceptance (SPEC section 10)
| Criterion | Status |
|---|---|
| Config loader rejects values without a source | Verified (Vitest) |
| Role-based routing works | Logic verified (Vitest); in-app on a phone pending (step 12) |
| Auth, roles, RLS | Logic verified in PGlite stand-in; real pgTAP run pending (needs Docker or `--linked`) and hosted push pending |
| App installs on Android | Pending (steps 1-3) |
| Works offline as a shell | Pending (steps 7-10) |
