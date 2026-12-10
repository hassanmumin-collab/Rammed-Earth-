import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import mdx from "@astrojs/mdx";
import tailwindcss from "@tailwindcss/vite";

// Static site (spec section 3). Set `site` to the deployed URL once a host is chosen.
// On GitHub Pages the site lives under /Rammed-Earth-/ (set PAGES=1 when building for it); everywhere else it is at the root.
const base = process.env.PAGES ? "/Rammed-Earth-/" : "/";
const to = (p) => base.replace(/\/$/, "") + p;
export default defineConfig({
  output: "static",
  site: "https://hassanmumin-collab.github.io",
  base,
  // The 3D Studio is the campus only: the old address of the studio index goes straight to it.
  redirects: { "/studio": to("/studio/campus/"), "/studio/hotel": to("/studio/campus/"), "/studio/meeting-hall": to("/studio/campus/"), "/studio/perimeter-wall": to("/studio/campus/") },
  integrations: [react(), mdx()],
  vite: { plugins: [tailwindcss()] },
});
