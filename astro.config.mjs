import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import mdx from "@astrojs/mdx";
import tailwindcss from "@tailwindcss/vite";

// Static site (spec section 3). Set `site` to the deployed URL once a host is chosen.
export default defineConfig({
  output: "static",
  integrations: [react(), mdx()],
  vite: { plugins: [tailwindcss()] },
});
