export interface SatelliteMeta {
  norad_id: number;
  name: string;
  short_name: string;
  operator: string;
  category: string;
  downlink_mhz: number;
  downlink_mode: string;
  color: string;
  launched: string;
}

export interface TLEResponse {
  norad_id: number;
  name: string;
  line1: string;
  line2: string;
  fetched_at: string;
  stale: boolean;
}

export interface PassEvent {
  aos: string;
  los: string;
  max_elevation_deg: number;
  max_elevation_time: string;
  aos_azimuth_deg: number;
  los_azimuth_deg: number;
  max_elevation_azimuth_deg: number;
  duration_seconds: number;
}

export interface PassesResponse {
  norad_id: number;
  name: string;
  color: string;
  generated_at: string;
  tle_stale: boolean;
  passes: PassEvent[];
}

export interface Observer {
  lat: number;
  lon: number;
  altMeters: number;
  label: string;
  /** IANA timezone for displaying local pass times, e.g. "America/New_York". */
  tz: string;
}

export interface LivePosition {
  norad_id: number;
  lat: number;
  lon: number;
  altKm: number;
  azimuth: number | null;
  elevation: number | null;
  rangeKm: number | null;
  visible: boolean;
}
