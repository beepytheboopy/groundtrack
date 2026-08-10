import * as satellite from "satellite.js";
import type { LivePosition, Observer } from "./types";

export interface TrackedSat {
  noradId: number;
  satrec: satellite.SatRec;
}

export function buildSatrec(noradId: number, line1: string, line2: string): TrackedSat {
  return { noradId, satrec: satellite.twoline2satrec(line1, line2) };
}

/** Propagate one satellite to `date` and return its live ground position,
 * plus az/el/range relative to the given observer (if provided). */
export function propagate(sat: TrackedSat, date: Date, observer?: Observer): LivePosition | null {
  const pv = satellite.propagate(sat.satrec, date);
  const posEci = pv.position;
  if (!posEci || typeof posEci === "boolean") return null;

  const gmst = satellite.gstime(date);
  const geo = satellite.eciToGeodetic(posEci, gmst);
  const lat = satellite.degreesLat(geo.latitude);
  const lon = satellite.degreesLong(geo.longitude);
  const altKm = geo.height;

  let azimuth: number | null = null;
  let elevation: number | null = null;
  let rangeKm: number | null = null;
  let visible = false;

  if (observer) {
    const observerGd = {
      latitude: satellite.degreesToRadians(observer.lat),
      longitude: satellite.degreesToRadians(observer.lon),
      height: observer.altMeters / 1000,
    };
    const lookAngles = satellite.ecfToLookAngles(observerGd, satellite.eciToEcf(posEci, gmst));
    azimuth = (lookAngles.azimuth * 180) / Math.PI;
    elevation = (lookAngles.elevation * 180) / Math.PI;
    rangeKm = lookAngles.rangeSat;
    visible = elevation >= 0;
  }

  return { norad_id: sat.noradId, lat, lon, altKm, azimuth, elevation, rangeKm, visible };
}

/** Sample the ground track for the next `minutes`, at `stepSeconds`
 * resolution, for drawing the orbit path on the map. */
export function groundTrack(sat: TrackedSat, from: Date, minutes: number, stepSeconds = 30): [number, number][] {
  const points: [number, number][] = [];
  const totalSteps = Math.floor((minutes * 60) / stepSeconds);
  for (let i = 0; i <= totalSteps; i++) {
    const t = new Date(from.getTime() + i * stepSeconds * 1000);
    const pos = propagate(sat, t);
    if (pos) points.push([pos.lat, pos.lon]);
  }
  return points;
}
