/** A path inside the site, with the base the site is published under (GitHub Pages serves it from /Rammed-Earth-/). */
export const u = (path: string) => import.meta.env.BASE_URL.replace(/\/$/, "") + path;
