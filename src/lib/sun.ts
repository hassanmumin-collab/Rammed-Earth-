/**
 * Sun position from latitude, day of the year and local SOLAR time (12.0 = sun due north or south).
 * Simple astronomical model (declination from day of year, hour angle from solar time). Accurate to well under
 * one degree for a showcase. Output angles are in degrees. Azimuth is measured clockwise from north.
 * Scene axes used by the viewer: +x east, +y up, -z north.
 */
export interface SunPosition {
  altitudeDeg: number;
  azimuthDeg: number;
  declinationDeg: number;
  /** Unit vector from the scene origin towards the sun. */
  direction: [number, number, number];
}

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function declinationDeg(dayOfYear: number): number {
  return 23.44 * Math.sin(rad((360 / 365) * (284 + dayOfYear)));
}

export function sunPosition(latitudeDeg: number, dayOfYear: number, solarHour: number): SunPosition {
  const phi = rad(latitudeDeg);
  const dec = declinationDeg(dayOfYear);
  const delta = rad(dec);
  const h = rad(15 * (solarHour - 12));
  const sinAlt = Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(h);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  // Azimuth from north, clockwise. Use atan2 so it is stable near the zenith (Mogadishu is near the equator).
  const east = -Math.cos(delta) * Math.sin(h);
  const north = Math.sin(delta) * Math.cos(phi) - Math.cos(delta) * Math.sin(phi) * Math.cos(h);
  let az = deg(Math.atan2(east, north));
  if (az < 0) az += 360;
  const a = rad(az);
  const direction: [number, number, number] = [Math.cos(alt) * Math.sin(a), Math.sin(alt), -Math.cos(alt) * Math.cos(a)];
  return { altitudeDeg: deg(alt), azimuthDeg: az, declinationDeg: dec, direction };
}

/** "07:30" from decimal hours. */
export function formatSolarTime(hour: number): string {
  const total = Math.round(hour * 60);
  const hh = Math.floor(total / 60) % 24;
  const mm = total % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}
