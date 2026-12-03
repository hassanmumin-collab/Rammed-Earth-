// Sun position for Mogadishu (spec 6.2: "real shadows for Mogadishu's latitude") and the 3D data files.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { declinationDeg, formatSolarTime, sunPosition } from "../src/lib/sun";
import { model as modelSchema, palette as paletteSchema } from "../src/lib/model-schema";

const LAT = 2.03917; // Mogadishu, from content/models/meeting-hall.json
const EQUINOX = 80;
const model = modelSchema.parse(JSON.parse(readFileSync("content/models/meeting-hall.json", "utf8")));
const palette = paletteSchema.parse(JSON.parse(readFileSync("content/materials/rammed-earth-palette.json", "utf8")));
const sources = (id: string) => parse(readFileSync(`content/sources/${id}.yaml`, "utf8"));

test.describe("sun position (checked against standard solar geometry)", () => {
  test("declination is near zero at the equinox and about +-23.4 degrees at the solstices", () => {
    expect(Math.abs(declinationDeg(EQUINOX))).toBeLessThan(1);
    expect(declinationDeg(172)).toBeGreaterThan(23.3);
    expect(declinationDeg(355)).toBeLessThan(-23.3);
  });
  test("at solar noon on the equinox the sun is almost overhead, slightly to the south of Mogadishu's zenith", () => {
    const s = sunPosition(LAT, EQUINOX, 12);
    // altitude = 90 - |latitude - declination|
    expect(s.altitudeDeg).toBeGreaterThan(87);
    expect(s.altitudeDeg).toBeLessThan(89);
    expect(Math.abs(s.azimuthDeg - 180)).toBeLessThan(2);
  });
  test("morning sun is in the east, afternoon sun in the west", () => {
    const am = sunPosition(LAT, EQUINOX, 8), pm = sunPosition(LAT, EQUINOX, 16);
    expect(am.azimuthDeg).toBeGreaterThan(60); expect(am.azimuthDeg).toBeLessThan(120);
    expect(pm.azimuthDeg).toBeGreaterThan(240); expect(pm.azimuthDeg).toBeLessThan(300);
    expect(am.direction[0]).toBeGreaterThan(0.3); expect(pm.direction[0]).toBeLessThan(-0.3);
  });
  test("at 08:00 solar time the sun is about 30 degrees up, the same height as at 16:00", () => {
    const am = sunPosition(LAT, EQUINOX, 8), pm = sunPosition(LAT, EQUINOX, 16);
    expect(am.altitudeDeg).toBeGreaterThan(28); expect(am.altitudeDeg).toBeLessThan(32);
    expect(Math.abs(am.altitudeDeg - pm.altitudeDeg)).toBeLessThan(0.01);
  });
  test("sunrise and sunset are close to 06:00 and 18:00, and it is night at midnight", () => {
    expect(Math.abs(sunPosition(LAT, EQUINOX, 6).altitudeDeg)).toBeLessThan(1);
    expect(Math.abs(sunPosition(LAT, EQUINOX, 18).altitudeDeg)).toBeLessThan(1);
    expect(sunPosition(LAT, EQUINOX, 0).altitudeDeg).toBeLessThan(-80);
    expect(sunPosition(LAT, EQUINOX, 20).altitudeDeg).toBeLessThan(-20);
  });
  test("the direction vector is a unit vector and points up only when the sun is up", () => {
    for (const h of [5, 7, 9, 12, 15, 17, 19]) {
      const s = sunPosition(LAT, EQUINOX, h);
      expect(Math.hypot(...s.direction)).toBeCloseTo(1, 6);
      expect(Math.sign(s.direction[1])).toBe(Math.sign(s.altitudeDeg));
    }
  });
  test("in June the sun passes north of Mogadishu at noon, in December south", () => {
    expect(Math.abs(sunPosition(LAT, 172, 12).azimuthDeg)).toBeLessThan(2); // due north, 0 or 360
    expect(Math.abs(sunPosition(LAT, 355, 12).azimuthDeg - 180)).toBeLessThan(2);
  });
  test("formats solar time", () => {
    expect(formatSolarTime(7.5)).toBe("07:30");
    expect(formatSolarTime(16.25)).toBe("16:15");
    expect(formatSolarTime(5)).toBe("05:00");
  });
});

test.describe("3D model data", () => {
  test("the model uses Mogadishu's recorded position", () => {
    expect(model.sun.latitude_deg).toBeCloseTo(2.04, 1);
    expect(model.sun.longitude_deg).toBeCloseTo(45.34, 1);
    expect(model.sun.timezone).toContain("UTC+3");
    expect(sources(model.sun.source).read_status).not.toBe("not_obtained");
  });
  test("every factual note carries at least one source, and every source exists and has been read; design notes carry none", () => {
    const notes = [...model.hotspots, ...model.cutaway.layers, ...model.build_sequence.stages];
    expect(notes.length).toBeGreaterThanOrEqual(12);
    for (const n of notes) {
      if (n.kind === "design") { expect(n.sources.length, n.id).toBe(0); expect(/\d/.test(n.note), `${n.id} has figures`).toBe(false); continue; }
      expect(n.sources.length, n.id).toBeGreaterThanOrEqual(1);
      for (const s of n.sources) expect(["partly_read", "read"], `${n.id} cites ${s.source}`).toContain(sources(s.source).read_status);
    }
  });
  test("note ids are unique and hotspots sit near the building", () => {
    const ids = [...model.hotspots, ...model.cutaway.layers].map((n) => n.id);
    // hotspot and layer ids may repeat across the two lists only for the bond beam
    expect(new Set(model.hotspots.map((h) => h.id)).size).toBe(model.hotspots.length);
    expect(new Set(model.cutaway.layers.map((h) => h.id)).size).toBe(model.cutaway.layers.length);
    expect(ids.length).toBeGreaterThan(0);
    for (const h of model.hotspots) { expect(Math.abs(h.position[0])).toBeLessThan(20); expect(Math.abs(h.position[2])).toBeLessThan(20); }
  });
  test("the illustrative sizes respect the minimums of the sources that the notes quote", () => {
    const d = model.dims;
    expect(d.wall_thickness_m).toBeGreaterThanOrEqual(0.4572);   // NMAC 14.7.4.12 A(2): 18 in. E.080 6.1: 0.40 m
    expect(d.wall_thickness_m).toBeGreaterThanOrEqual(0.40);
    expect(palette.lift_height_m).toBeLessThanOrEqual(0.15);      // E.080 article 14: layers up to 0.15 m
    expect(palette.lift_height_m).toBeLessThanOrEqual(0.2032);    // NMAC 14.7.4.14 G(2): 8 in
    expect(d.plinth_height_m).toBeGreaterThanOrEqual(0.30);       // E.080 7.2: 0.30 m (NMAC 6 in = 0.1524 m)
    expect(d.footing_depth_m).toBeGreaterThanOrEqual(0.60);       // E.080 7.1: 0.60 m
    expect(d.footing_width_m).toBeGreaterThanOrEqual(0.60);
    expect(d.bond_beam_depth_m).toBeCloseTo(0.1524, 1);           // NMAC 14.7.4.17 A: nominal 6 in
    expect(d.wall_height_m).toBeGreaterThan(3.66);                 // exceeds NMAC Table 1's 144 in, and the hotspot says so
  });
  test("one tile holds a whole number of lift bands", () => {
    expect(palette.tile_size_m / palette.lift_height_m).toBeCloseTo(Math.round(palette.tile_size_m / palette.lift_height_m), 6);
  });
});

test.describe("rammed earth palette (spec 6.6)", () => {
  const hsl = (hex: string) => {
    const n = parseInt(hex.slice(1), 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    let h = 0;
    if (d !== 0) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: ((h * 60) + 360) % 360, s, l };
  };
  test("the palette is labelled illustrative and records that no site photo exists yet", () => {
    expect(palette.status).toBe("illustrative");
    expect(palette.photo_source).toBeNull();
    expect(palette.status_note).toMatch(/photograph/i);
  });
  test("every band colour is a natural earth tone: warm ochre, buff, red or brown, never white or grey", () => {
    for (const c of palette.band_colours) {
      const { h, s, l } = hsl(c);
      expect(h, c).toBeGreaterThanOrEqual(15); expect(h, c).toBeLessThanOrEqual(45);
      expect(s, c).toBeGreaterThanOrEqual(0.3);
      expect(l, c).toBeGreaterThanOrEqual(0.35); expect(l, c).toBeLessThanOrEqual(0.75);
    }
  });
  test("tonal variation from band to band is slight", () => {
    const ls = palette.band_colours.map((c) => hsl(c).l);
    expect(Math.max(...ls) - Math.min(...ls)).toBeLessThan(0.15);
  });
  test("each building has a slight shade variation of the same palette", () => {
    for (const k of ["meeting_hall", "hotel", "perimeter_wall"]) expect(palette.building_shades[k], k).toBeDefined();
  });
  test("ageing is light: no heavy darkening", () => {
    expect(palette.ageing.base_darkening).toBeLessThanOrEqual(0.3);
    expect(palette.ageing.below_eaves_darkening).toBeLessThanOrEqual(0.2);
  });
});
