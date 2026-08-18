"""
Static catalog of weather satellites tracked by the dashboard.

NORAD catalog numbers are the stable identifiers used to pull live TLE
(orbital element) data from CelesTrak at request time -- nothing about
a satellite's *position* is hard-coded here, only which spacecraft the
user is allowed to pick from and how to talk to it on the ground.

Feel free to extend this list -- any object with a valid NORAD ID that
CelesTrak carries in its "weather" or "noaa" GP catalogs will work.
"""

WEATHER_SATELLITES = [
    {
        "norad_id": 40069,
        "name": "METEOR-M2",
        "short_name": "METEOR-M2",
        "operator": "Roscosmos / Roshydromet",
        "category": "Polar (LRPT/APT imaging)",
        "downlink_mhz": 137.100,
        "downlink_mode": "LRPT (QPSK)",
        "color": "#4ADE80",
        "launched": "2014-07-08",
    },
    {
        "norad_id": 59051,
        "name": "METEOR-M2 4",
        "short_name": "METEOR-M2 4",
        "operator": "Roscosmos / Roshydromet",
        "category": "Polar (LRPT/APT imaging)",
        "downlink_mhz": 137.900,
        "downlink_mode": "LRPT (QPSK)",
        "color": "#16A34A",
        "launched": "2024-02-29",
    },
    {
        "norad_id": 57166,
        "name": "METEOR-M2 3",
        "short_name": "METEOR-M2 3",
        "operator": "Roscosmos / Roshydromet",
        "category": "Polar (LRPT/APT imaging)",
        "downlink_mhz": 137.900,
        "downlink_mode": "LRPT (QPSK)",
        "color": "#22C55E",
        "launched": "2023-06-27",
    },
    {
        "norad_id": 25338,
        "name": "NOAA-15",
        "short_name": "NOAA-15",
        "operator": "NOAA",
        "category": "Polar (APT imaging)",
        "downlink_mhz": 137.620,
        "downlink_mode": "APT (AM)",
        "color": "#38BDF8",
        "launched": "1998-05-13",
    },
    {
        "norad_id": 28654,
        "name": "NOAA-18",
        "short_name": "NOAA-18",
        "operator": "NOAA",
        "category": "Polar (APT imaging)",
        "downlink_mhz": 137.9125,
        "downlink_mode": "APT (AM)",
        "color": "#0EA5E9",
        "launched": "2005-05-20",
    },
    {
        "norad_id": 33591,
        "name": "NOAA-19",
        "short_name": "NOAA-19",
        "operator": "NOAA",
        "category": "Polar (APT imaging)",
        "downlink_mhz": 137.100,
        "downlink_mode": "APT (AM)",
        "color": "#0284C7",
        "launched": "2009-02-06",
    },
    {
        "norad_id": 41866,
        "name": "GOES-16",
        "short_name": "GOES-16",
        "operator": "NOAA / NASA",
        "category": "Geostationary (GOES-R series)",
        "downlink_mhz": 1686.6,
        "downlink_mode": "HRIT/EMWIN",
        "color": "#F59E0B",
        "launched": "2016-11-19",
    },
    {
        "norad_id": 51850,
        "name": "GOES-18",
        "short_name": "GOES-18",
        "operator": "NOAA / NASA",
        "category": "Geostationary (GOES-R series)",
        "downlink_mhz": 1686.6,
        "downlink_mode": "HRIT/EMWIN",
        "color": "#FB923C",
        "launched": "2022-03-01",
    },
]

CATALOG_BY_ID = {sat["norad_id"]: sat for sat in WEATHER_SATELLITES}
