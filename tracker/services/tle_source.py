"""
Fetches and caches TLE (orbital element) data from CelesTrak.

CelesTrak's GP (General Perturbations) API returns current elements for
a single object by NORAD catalog number, no API key required:

    https://celestrak.org/NORAD/elements/gp.php?CATNR=<id>&FORMAT=TLE

We cache the result in the database for TLE_CACHE_MINUTES so that a
dashboard with several satellites selected, refreshed repeatedly by a
user, doesn't hammer the upstream service. TLEs for LEO weather sats are
generally valid for pass prediction over a few days, so a short cache
window keeps things fresh without being wasteful.
"""
from __future__ import annotations

import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import timedelta

from django.utils import timezone

from tracker.catalog import CATALOG_BY_ID
from tracker.models import TLECache

CELESTRAK_URL = "https://celestrak.org/NORAD/elements/gp.php?CATNR={norad_id}&FORMAT=TLE"
TLE_CACHE_MINUTES = 120
REQUEST_TIMEOUT_SECONDS = 8


class TLEUnavailable(RuntimeError):
    """Raised when a TLE can't be fetched fresh and no usable cache exists."""


@dataclass
class TLE:
    norad_id: int
    name: str
    line1: str
    line2: str
    fetched_at: str
    stale: bool = False


def _fetch_from_celestrak(norad_id: int) -> tuple[str, str, str]:
    url = CELESTRAK_URL.format(norad_id=norad_id)
    req = urllib.request.Request(url, headers={"User-Agent": "satellite-tracker-dashboard/1.0"})
    with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_SECONDS) as resp:
        body = resp.read().decode("utf-8").strip()

    lines = [ln.strip() for ln in body.splitlines() if ln.strip()]
    if len(lines) < 3 or not lines[1].startswith("1 ") or not lines[2].startswith("2 "):
        raise TLEUnavailable(f"CelesTrak returned no valid TLE for NORAD {norad_id}")
    return lines[0], lines[1], lines[2]


def get_tle(norad_id: int, force_refresh: bool = False) -> TLE:
    """Return a usable TLE for norad_id, fetching from CelesTrak if the
    cached copy is missing or stale. Falls back to a stale cache entry
    (flagged as such) if the network call fails, so the dashboard keeps
    working during a transient outage."""

    cached = TLECache.objects.filter(norad_id=norad_id).first()
    cache_fresh = (
        cached is not None
        and timezone.now() - cached.fetched_at < timedelta(minutes=TLE_CACHE_MINUTES)
    )

    if cache_fresh and not force_refresh:
        return TLE(norad_id, cached.name, cached.line1, cached.line2, cached.fetched_at.isoformat())

    fallback_name = CATALOG_BY_ID.get(norad_id, {}).get("name", str(norad_id))
    try:
        name, line1, line2 = _fetch_from_celestrak(norad_id)
        cached, _ = TLECache.objects.update_or_create(
            norad_id=norad_id,
            defaults={"name": name or fallback_name, "line1": line1, "line2": line2},
        )
        return TLE(norad_id, cached.name, cached.line1, cached.line2, cached.fetched_at.isoformat())
    except (urllib.error.URLError, TLEUnavailable, TimeoutError) as exc:
        if cached is not None:
            return TLE(
                norad_id, cached.name, cached.line1, cached.line2,
                cached.fetched_at.isoformat(), stale=True,
            )
        raise TLEUnavailable(
            f"Could not reach CelesTrak for NORAD {norad_id} and no cached TLE exists"
        ) from exc
