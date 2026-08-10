import json
from datetime import datetime, timezone as dt_timezone

from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.http import require_GET

from tracker.catalog import WEATHER_SATELLITES, CATALOG_BY_ID
from tracker.services.passes import predict_passes
from tracker.services.tle_source import get_tle, TLEUnavailable


def index(request):
    return render(request, "tracker/index.html", {"satellites": WEATHER_SATELLITES})


@require_GET
def api_satellites(request):
    return JsonResponse({"satellites": WEATHER_SATELLITES})


@require_GET
def api_tle(request, norad_id: int):
    try:
        tle = get_tle(norad_id)
    except TLEUnavailable as exc:
        return JsonResponse({"error": str(exc)}, status=502)

    return JsonResponse(
        {
            "norad_id": tle.norad_id,
            "name": tle.name,
            "line1": tle.line1,
            "line2": tle.line2,
            "fetched_at": tle.fetched_at,
            "stale": tle.stale,
        }
    )


@require_GET
def api_passes(request):
    try:
        norad_id = int(request.GET["norad_id"])
        lat = float(request.GET["lat"])
        lon = float(request.GET["lon"])
        alt_m = float(request.GET.get("alt", 0))
        days = min(float(request.GET.get("days", 5)), 10)
        min_elevation = max(0.0, min(float(request.GET.get("min_elevation", 15)), 89))
    except (KeyError, ValueError):
        return JsonResponse({"error": "Missing or invalid query parameters"}, status=400)

    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return JsonResponse({"error": "lat/lon out of range"}, status=400)

    try:
        tle = get_tle(norad_id)
    except TLEUnavailable as exc:
        return JsonResponse({"error": str(exc)}, status=502)

    start = datetime.now(dt_timezone.utc)
    passes = predict_passes(
        tle.line1,
        tle.line2,
        lat,
        lon,
        alt_m / 1000.0,
        start,
        days=days,
        min_elevation_deg=min_elevation,
    )

    sat_meta = CATALOG_BY_ID.get(norad_id, {})
    return JsonResponse(
        {
            "norad_id": norad_id,
            "name": tle.name,
            "color": sat_meta.get("color", "#4ADE80"),
            "generated_at": start.isoformat(),
            "tle_stale": tle.stale,
            "passes": [
                {
                    "aos": p.aos.isoformat(),
                    "los": p.los.isoformat(),
                    "max_elevation_deg": p.max_elevation_deg,
                    "max_elevation_time": p.max_elevation_time.isoformat(),
                    "aos_azimuth_deg": p.aos_azimuth_deg,
                    "los_azimuth_deg": p.los_azimuth_deg,
                    "max_elevation_azimuth_deg": p.max_elevation_azimuth_deg,
                    "duration_seconds": p.duration_seconds,
                }
                for p in passes
            ],
        }
    )
