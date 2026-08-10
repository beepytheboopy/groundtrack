import type { SatelliteMeta, TLEResponse, PassesResponse } from "./types";

async function getJSON<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  satellites(): Promise<{ satellites: SatelliteMeta[] }> {
    return getJSON("/api/satellites/");
  },

  tle(noradId: number): Promise<TLEResponse> {
    return getJSON(`/api/tle/${noradId}/`);
  },

  passes(params: {
    noradId: number;
    lat: number;
    lon: number;
    altMeters: number;
    days: number;
    minElevation: number;
  }): Promise<PassesResponse> {
    const qs = new URLSearchParams({
      norad_id: String(params.noradId),
      lat: String(params.lat),
      lon: String(params.lon),
      alt: String(params.altMeters),
      days: String(params.days),
      min_elevation: String(params.minElevation),
    });
    return getJSON(`/api/passes/?${qs.toString()}`);
  },
};
