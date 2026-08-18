# GROUNDTRACK — Weather Satellite Pass Planner

A dashboard for picking weather satellites (METEOR-M2, NOAA-15/18/19, GOES-16/18,
etc.), watching them move on a live map, and finding the next windows when
each one is high enough above your horizon to receive its downlink signal.

![img](assets/screenshot.png)

**Stack:** Django (backend + orbital math) · vanilla TypeScript (bundled with
esbuild) · Leaflet (map) · `satellite.js` (client-side SGP4 for the live map) ·
`sgp4` (server-side SGP4 for pass prediction).

## How it works

- **Satellite catalog** (`tracker/catalog.py`) — a static list of weather
  satellites with their NORAD catalog numbers, downlink frequency/mode, and
  a display color. Add more entries here to track other spacecraft.
- **TLE fetching** (`tracker/services/tle_source.py`) — orbital elements are
  never hard-coded. The backend pulls current TLEs from
  [CelesTrak](https://celestrak.org)'s public GP API on demand and caches
  them in the database for two hours, falling back to a stale cached copy
  if CelesTrak is briefly unreachable.
- **Pass prediction** (`tracker/services/passes.py`) — pure-Python SGP4
  propagation plus a TEME→ECEF→topocentric (az/el/range) transform, with
  bisection to refine AOS/LOS crossing times. No external prediction
  service is used.
- **Live map** (`frontend/src/map.ts`, `propagate.ts`) — once a TLE is
  fetched, the *browser* propagates the satellite's position every second
  using `satellite.js`, so the live map doesn't need to poll the server.
- **Sky plot** (`frontend/src/skyplot.ts`) — clicking a pass in the table
  draws the classic ground-station polar plot (azimuth around the rim,
  elevation from horizon at the edge to zenith at the center) for that
  specific pass.

## Requirements

- Python 3.11+
- Node.js 18+ (only needed if you want to rebuild the TypeScript bundle —
  a pre-built `tracker/static/tracker/js/bundle.js` is already included)
- Outbound network access to `celestrak.org` (for live TLE data). If your
  deployment environment blocks this, TLE lookups will return a 502 until
  a cached copy exists.

## Setup

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

python3 manage.py migrate
python3 manage.py runserver
```

Open http://127.0.0.1:8000/.

## Rebuilding the frontend

The TypeScript source lives in `frontend/src/`. The compiled bundle is
checked in at `tracker/static/tracker/js/bundle.js`, so this step is only
needed if you change the TS code:

```bash
cd frontend
npm install
npm run build      # one-off build -> ../tracker/static/tracker/js/bundle.js
npm run watch       # rebuild on save, during development
npm run typecheck   # tsc --noEmit
```

## API

| Endpoint | Description |
|---|---|
| `GET /api/satellites/` | Static catalog of trackable weather satellites |
| `GET /api/tle/<norad_id>/` | Current (cached) TLE for one satellite |
| `GET /api/passes/?norad_id=&lat=&lon=&alt=&days=&min_elevation=` | Upcoming passes for a satellite over a ground station |

## Notes & known simplifications

- Pass geometry ignores atmospheric refraction and uses a simplified
  GMST rotation (no polar motion/nutation) — accurate to a well within a
  degree, which is what matters for planning a capture window, but not
  survey-grade.
- Geostationary satellites (GOES) don't rise and set the way LEO birds do;
  the predictor reports them as one long "pass" if they're above your
  minimum elevation, or none if they're always below your horizon.
- The satellite catalog's NORAD IDs are current as of mid-2026. If a
  spacecraft is deorbited or renumbered, update `tracker/catalog.py`.
