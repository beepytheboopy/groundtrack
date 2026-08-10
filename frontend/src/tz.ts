/** Offline longitude/latitude -> IANA timezone guesser.
 *
 * This is intentionally approximate: it uses bounding boxes for the zones
 * that matter for a ground-station dashboard, falling back to a solar-time
 * estimate for ocean/uncovered regions. Good enough for displaying local
 * pass times; not a replacement for a full tz-shapefile lookup.
 */

interface TzBox {
  tz: string;
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  /** Optional country/region hint used only for picking between overlapping boxes. */
  contains?: (lat: number, lon: number) => boolean;
}

// Order matters: first match wins. Roughly west -> east, with the
// most-specific (most commonly used) zones before their broader neighbours.
const TZ_BOXES: TzBox[] = [
  // North America
  { tz: "America/Anchorage", minLat: 51, maxLat: 72, minLon: -180, maxLon: -130 },
  { tz: "America/Los_Angeles", minLat: 24, maxLat: 60, minLon: -130, maxLon: -114 },
  { tz: "America/Denver", minLat: 24, maxLat: 60, minLon: -114, maxLon: -102 },
  { tz: "America/Chicago", minLat: 24, maxLat: 60, minLon: -102, maxLon: -85 },
  { tz: "America/New_York", minLat: 24, maxLat: 60, minLon: -85, maxLon: -65 },
  { tz: "America/Halifax", minLat: 40, maxLat: 60, minLon: -72, maxLon: -50 },
  { tz: "America/St_Johns", minLat: 45, maxLat: 54, minLon: -60, maxLon: -52 },
  { tz: "America/Mexico_City", minLat: 14, maxLat: 32, minLon: -118, maxLon: -86 },
  { tz: "America/Sao_Paulo", minLat: -34, maxLat: 5, minLon: -75, maxLon: -30 },
  { tz: "America/Argentina/Buenos_Aires", minLat: -55, maxLat: -21, minLon: -74, maxLon: -53 },
  { tz: "America/Santiago", minLat: -56, maxLat: -17, minLon: -76, maxLon: -66 },
  { tz: "America/Bogota", minLat: -5, maxLat: 13, minLon: -80, maxLon: -66 },

  // Europe
  { tz: "Europe/London", minLat: 49, maxLat: 61, minLon: -11, maxLon: 2 },
  { tz: "Atlantic/Reykjavik", minLat: 62, maxLat: 68, minLon: -25, maxLon: -12 },
  { tz: "Europe/Lisbon", minLat: 32, maxLat: 44, minLon: -32, maxLon: -6 },
  { tz: "Europe/Madrid", minLat: 35, maxLat: 45, minLon: -10, maxLon: 4 },
  { tz: "Europe/Paris", minLat: 41, maxLat: 52, minLon: -6, maxLon: 10 },
  { tz: "Europe/Berlin", minLat: 47, maxLat: 56, minLon: 5, maxLon: 16 },
  { tz: "Europe/Rome", minLat: 36, maxLat: 47, minLon: 6, maxLon: 19 },
  { tz: "Europe/Warsaw", minLat: 48, maxLat: 56, minLon: 13, maxLon: 25 },
  { tz: "Europe/Stockholm", minLat: 55, maxLat: 70, minLon: 10, maxLon: 25 },
  { tz: "Europe/Helsinki", minLat: 59, maxLat: 71, minLon: 19, maxLon: 32 },
  { tz: "Europe/Athens", minLat: 34, maxLat: 42, minLon: 19, maxLon: 30 },
  { tz: "Europe/Bucharest", minLat: 43, maxLat: 49, minLon: 20, maxLon: 30 },
  { tz: "Europe/Kyiv", minLat: 44, maxLat: 53, minLon: 22, maxLon: 41 },
  { tz: "Europe/Moscow", minLat: 50, maxLat: 72, minLon: 27, maxLon: 61 },
  { tz: "Europe/Istanbul", minLat: 35, maxLat: 43, minLon: 25, maxLon: 45 },

  // Africa
  { tz: "Africa/Casablanca", minLat: 27, maxLat: 36, minLon: -18, maxLon: -1 },
  { tz: "Africa/Lagos", minLat: 2, maxLat: 16, minLon: -3, maxLon: 16 },
  { tz: "Africa/Cairo", minLat: 21, maxLat: 32, minLon: 24, maxLon: 37 },
  { tz: "Africa/Johannesburg", minLat: -35, maxLat: -22, minLon: 15, maxLon: 34 },
  { tz: "Africa/Nairobi", minLat: -12, maxLat: 6, minLon: 33, maxLon: 43 },

  // Middle East / Central Asia
  { tz: "Asia/Dubai", minLat: 22, maxLat: 27, minLon: 51, maxLon: 57 },
  { tz: "Asia/Tehran", minLat: 25, maxLat: 40, minLon: 44, maxLon: 63 },
  { tz: "Asia/Karachi", minLat: 23, maxLat: 37, minLon: 60, maxLon: 78 },
  { tz: "Asia/Kolkata", minLat: 6, maxLat: 36, minLon: 68, maxLon: 90 },
  { tz: "Asia/Dhaka", minLat: 20, maxLat: 27, minLon: 88, maxLon: 93 },
  { tz: "Asia/Bangkok", minLat: 5, maxLat: 21, minLon: 97, maxLon: 106 },
  { tz: "Asia/Shanghai", minLat: 18, maxLat: 54, minLon: 90, maxLon: 135 },
  { tz: "Asia/Tokyo", minLat: 24, maxLat: 46, minLon: 128, maxLon: 147 },
  { tz: "Asia/Seoul", minLat: 33, maxLat: 43, minLon: 124, maxLon: 131 },
  { tz: "Asia/Singapore", minLat: 0, maxLat: 2.5, minLon: 103, maxLon: 105 },
  { tz: "Asia/Jakarta", minLat: -11, maxLat: 6, minLon: 95, maxLon: 142 },

  // Oceania
  { tz: "Australia/Perth", minLat: -40, maxLat: -10, minLon: 112, maxLon: 129 },
  { tz: "Australia/Darwin", minLat: -26, maxLat: -10, minLon: 129, maxLon: 138 },
  { tz: "Australia/Adelaide", minLat: -39, maxLat: -25, minLon: 129, maxLon: 141 },
  { tz: "Australia/Brisbane", minLat: -30, maxLat: -10, minLon: 141, maxLon: 154 },
  { tz: "Australia/Sydney", minLat: -40, maxLat: -28, minLon: 140, maxLon: 154 },
  { tz: "Pacific/Auckland", minLat: -48, maxLat: -33, minLon: 165, maxLon: 180 },
  { tz: "Pacific/Fiji", minLat: -22, maxLat: -12, minLon: 176, maxLon: -178 },
  { tz: "Pacific/Honolulu", minLat: 18, maxLat: 23, minLon: -161, maxLon: -154 },
];

/** Best-effort IANA timezone for a ground station. Falls back to a
 * Etc/GMT±N zone derived from longitude when nothing else matches (oceans,
 * polar regions). */
export function guessTimeZone(lat: number, lon: number): string {
  // Normalize longitude to [-180, 180)
  const l = ((lon + 180) % 360 + 360) % 360 - 180;

  for (const box of TZ_BOXES) {
    if (lat < box.minLat || lat > box.maxLat) continue;
    if (box.minLon <= box.maxLon) {
      if (l < box.minLon || l > box.maxLon) continue;
    } else {
      // Box wraps the antimeridian
      if (l < box.minLon && l > box.maxLon) continue;
    }
    if (box.contains && !box.contains(lat, l)) continue;
    return box.tz;
  }

  // Fallback: solar time rounded to the nearest hour, expressed as Etc/GMT±N.
  // Note the POSIX sign convention: Etc/GMT-5 is UTC+5 (east).
  const offsetHours = Math.round(l / 15);
  const clamped = Math.max(-12, Math.min(14, offsetHours));
  const sign = clamped >= 0 ? "-" : "+";
  return `Etc/GMT${sign}${Math.abs(clamped)}`;
}

/** Short display label for a timezone, e.g. "EDT", "CEST", "UTC+5:30". */
export function tzAbbrev(tz: string, at: Date): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "short",
    }).formatToParts(at);
    const name = parts.find((p) => p.type === "timeZoneName")?.value;
    return name ?? tz;
  } catch {
    return tz;
  }
}
