import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import mdx from "@astrojs/mdx";
import tailwindcss from "@tailwindcss/vite";

// Static site (spec section 3). Set `site` to the deployed URL once a host is chosen.
export default defineConfig({
  output: "static",
  // The 3D Studio is the campus only: the old address of the studio index goes straight to it.
  redirects: { "/studio": "/studio/campus/", "/studio/hotel": "/studio/campus/", "/studio/meeting-hall": "/studio/campus/", "/studio/perimeter-wall": "/studio/campus/" },
  integrations: [react(), mdx()],
  vite: { plugins: [tailwindcss()] },
});
