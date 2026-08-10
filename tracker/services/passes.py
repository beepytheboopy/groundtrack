"""
Satellite pass prediction: given a TLE and a ground observer, finds the
upcoming windows during which the satellite is above a minimum elevation
(i.e. usable for receiving its downlink signal).

Math summary
------------
1. Propagate the TLE with SGP4 to get the satellite's position in the
   TEME (True Equator, Mean Equinox) inertial frame at each time step.
2. Rotate TEME -> ECEF using Greenwich Mean Sidereal Time (GMST). This
   ignores polar motion / nutation, which is well within tolerance for
   amateur pass prediction (sub-degree).
3. Convert the observer's geodetic lat/lon/alt to an ECEF position using
   the WGS84 ellipsoid, then rotate the satellite-minus-observer vector
   into the observer's local South-East-Zenith (SEZ) frame to get
   azimuth, elevation and slant range.
4. Walk forward in time; whenever elevation crosses the minimum threshold
   going up, that's AOS (Acquisition Of Signal); when it drops back below,
   that's LOS (Loss Of Signal). The highest elevation in between is the
   pass's culmination point, generally the best moment to capture signal.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone as dt_timezone

from sgp4.api import Satrec, jday

WGS84_A = 6378.137  # semi-major axis, km
WGS84_F = 1 / 298.257223563  # flattening
WGS84_E2 = WGS84_F * (2 - WGS84_F)


@dataclass
class PassEvent:
    aos: datetime
    los: datetime
    max_elevation_deg: float
    max_elevation_time: datetime
    aos_azimuth_deg: float
    los_azimuth_deg: float
    max_elevation_azimuth_deg: float
    duration_seconds: float
    samples: list = field(default_factory=list)


def _gmst_radians(dt: datetime) -> float:
    """Greenwich Mean Sidereal Time in radians (Vallado / IAU-82 approx)."""
    jd = _to_julian_date(dt)
    t = (jd - 2451545.0) / 36525.0
    gmst_sec = (
        67310.54841
        + (876600 * 3600 + 8640184.812866) * t
        + 0.093104 * t * t
        - 6.2e-6 * t * t * t
    )
    gmst_deg = (gmst_sec % 86400.0) / 240.0  # 86400 s = 360 deg -> 240 s/deg
    return math.radians(gmst_deg % 360.0)


def _to_julian_date(dt: datetime) -> float:
    dt = dt.astimezone(dt_timezone.utc)
    jd, fr = jday(dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second + dt.microsecond / 1e6)
    return jd + fr


def _teme_to_ecef(r_teme, dt: datetime):
    theta = _gmst_radians(dt)
    c, s = math.cos(theta), math.sin(theta)
    x, y, z = r_teme
    return (c * x + s * y, -s * x + c * y, z)


def _observer_ecef(lat_deg: float, lon_deg: float, alt_km: float):
    lat, lon = math.radians(lat_deg), math.radians(lon_deg)
    sin_lat = math.sin(lat)
    n = WGS84_A / math.sqrt(1 - WGS84_E2 * sin_lat * sin_lat)
    x = (n + alt_km) * math.cos(lat) * math.cos(lon)
    y = (n + alt_km) * math.cos(lat) * math.sin(lon)
    z = (n * (1 - WGS84_E2) + alt_km) * sin_lat
    return (x, y, z)


def _az_el_range(sat_ecef, obs_ecef, lat_deg: float, lon_deg: float):
    dx = sat_ecef[0] - obs_ecef[0]
    dy = sat_ecef[1] - obs_ecef[1]
    dz = sat_ecef[2] - obs_ecef[2]
    rng = math.sqrt(dx * dx + dy * dy + dz * dz)

    lat, lon = math.radians(lat_deg), math.radians(lon_deg)
    sin_lat, cos_lat = math.sin(lat), math.cos(lat)
    sin_lon, cos_lon = math.sin(lon), math.cos(lon)

    south = sin_lat * cos_lon * dx + sin_lat * sin_lon * dy - cos_lat * dz
    east = -sin_lon * dx + cos_lon * dy
    zenith = cos_lat * cos_lon * dx + cos_lat * sin_lon * dy + sin_lat * dz

    elevation = math.degrees(math.asin(zenith / rng))
    azimuth = math.degrees(math.atan2(east, -south)) % 360.0
    return azimuth, elevation, rng


def elevation_at(satrec: Satrec, dt: datetime, lat_deg: float, lon_deg: float, alt_km: float):
    jd, fr = jday(*_dt_parts(dt))
    err, r, _v = satrec.sgp4(jd, fr)
    if err != 0:
        return None
    sat_ecef = _teme_to_ecef(r, dt)
    obs_ecef = _observer_ecef(lat_deg, lon_deg, alt_km)
    return _az_el_range(sat_ecef, obs_ecef, lat_deg, lon_deg)


def _dt_parts(dt: datetime):
    dt = dt.astimezone(dt_timezone.utc)
    return dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second + dt.microsecond / 1e6


def _refine_crossing(satrec, t_before, t_after, lat, lon, alt, threshold):
    """Bisect between two timestamps straddling the elevation threshold
    to find the crossing time to sub-second precision."""
    for _ in range(20):
        t_mid = t_before + (t_after - t_before) / 2
        result = elevation_at(satrec, t_mid, lat, lon, alt)
        elev = result[1] if result else -90
        if elev < threshold:
            t_before = t_mid
        else:
            t_after = t_mid
    return t_before + (t_after - t_before) / 2


def predict_passes(
    line1: str,
    line2: str,
    lat_deg: float,
    lon_deg: float,
    alt_km: float,
    start: datetime,
    days: float = 5.0,
    min_elevation_deg: float = 10.0,
    step_seconds: int = 30,
    max_passes: int = 40,
) -> list[PassEvent]:
    satrec = Satrec.twoline2rv(line1, line2)

    end = start + timedelta(days=days)
    t = start
    step = timedelta(seconds=step_seconds)

    passes: list[PassEvent] = []
    in_pass = False
    pass_start = None
    prev_t = t
    prev_result = elevation_at(satrec, t, lat_deg, lon_deg, alt_km)
    best_elev = -90.0
    best_time = t
    best_az = 0.0
    aos_az = 0.0

    while t <= end and len(passes) < max_passes:
        result = elevation_at(satrec, t, lat_deg, lon_deg, alt_km)
        elev = result[1] if result else -90.0
        prev_elev = prev_result[1] if prev_result else -90.0

        if not in_pass and prev_elev < min_elevation_deg <= elev:
            aos_time = _refine_crossing(satrec, prev_t, t, lat_deg, lon_deg, alt_km, min_elevation_deg)
            aos_result = elevation_at(satrec, aos_time, lat_deg, lon_deg, alt_km)
            aos_az = aos_result[0] if aos_result else 0.0
            in_pass = True
            pass_start = aos_time
            best_elev, best_time, best_az = elev, t, (result[0] if result else 0.0)

        elif in_pass:
            if elev > best_elev:
                best_elev, best_time, best_az = elev, t, (result[0] if result else 0.0)
            if elev < min_elevation_deg <= prev_elev:
                los_time = _refine_crossing(satrec, prev_t, t, lat_deg, lon_deg, alt_km, min_elevation_deg)
                los_result = elevation_at(satrec, los_time, lat_deg, lon_deg, alt_km)
                los_az = los_result[0] if los_result else 0.0
                passes.append(
                    PassEvent(
                        aos=pass_start,
                        los=los_time,
                        max_elevation_deg=round(best_elev, 1),
                        max_elevation_time=best_time,
                        aos_azimuth_deg=round(aos_az, 1),
                        los_azimuth_deg=round(los_az, 1),
                        max_elevation_azimuth_deg=round(best_az, 1),
                        duration_seconds=(los_time - pass_start).total_seconds(),
                    )
                )
                in_pass = False

        prev_t, prev_result = t, result
        t += step

    # A pass still in progress at the end of the search window (common for
    # geostationary birds, which never truly "set") is reported as open-ended.
    if in_pass and pass_start is not None:
        passes.append(
            PassEvent(
                aos=pass_start,
                los=end,
                max_elevation_deg=round(best_elev, 1),
                max_elevation_time=best_time,
                aos_azimuth_deg=round(aos_az, 1),
                los_azimuth_deg=0.0,
                max_elevation_azimuth_deg=round(best_az, 1),
                duration_seconds=(end - pass_start).total_seconds(),
            )
        )

    return passes
