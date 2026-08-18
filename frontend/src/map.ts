import L from "leaflet";
import type { LivePosition, Observer, SatelliteMeta, PassEvent } from "./types";
import type { TrackedSat } from "./propagate";
import { propagate } from "./propagate";

const SAT_ICON_SIZE = 12;

function satIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: "sat-marker",
    html: `<span class="sat-dot" style="--sat-color:${color}"></span>`,
    iconSize: [SAT_ICON_SIZE, SAT_ICON_SIZE],
    iconAnchor: [SAT_ICON_SIZE / 2, SAT_ICON_SIZE / 2],
  });
}

/** Footprint radius (km) approximating the horizon-visibility circle for a
 * satellite at a given altitude, assuming a 0-degree minimum elevation. */
function footprintRadiusKm(altKm: number): number {
  const earthR = 6371;
  const centralAngle = Math.acos(earthR / (earthR + altKm));
  return earthR * centralAngle;
}

export class LiveMap {
  private map: L.Map;
  private satMarkers = new Map<number, L.Marker>();
  private satTracks = new Map<number, L.Polyline>();
  private satFootprints = new Map<number, L.Circle>();
  private observerMarker: L.Marker | null = null;
  private observerRangeCircle: L.Circle | null = null;

  constructor(containerId: string) {
    this.map = L.map(containerId, {
      worldCopyJump: true,
      minZoom: 2,
      zoomControl: true,
    }).setView([20, 0], 2);

    // CARTO retired the `dark_matter` tile endpoint (now 404s); `dark_all`
    // is the current dark basemap.
    L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
      subdomains: "abcd",
      maxZoom: 19,
    }).addTo(this.map);
  }

  setObserver(observer: Observer): void {
    if (this.observerMarker) {
      this.observerMarker.setLatLng([observer.lat, observer.lon]);
    } else {
      this.observerMarker = L.marker([observer.lat, observer.lon], {
        icon: L.divIcon({
          className: "observer-marker",
          html: `<span class="observer-dot"></span>`,
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        }),
      })
        .addTo(this.map)
        .bindTooltip(observer.label || "Ground station", { direction: "top" });
    }

    if (this.observerRangeCircle) {
      this.observerRangeCircle.setLatLng([observer.lat, observer.lon]);
    } else {
      this.observerRangeCircle = L.circle([observer.lat, observer.lon], {
        radius: 2500 * 1000,
        color: "#94A3B8",
        weight: 1,
        dashArray: "4 6",
        fillOpacity: 0,
        opacity: 0.35,
      }).addTo(this.map);
    }
  }

  centerOnObserver(observer: Observer, zoom = 4): void {
    this.map.setView([observer.lat, observer.lon], zoom);
  }

  upsertSatellite(meta: SatelliteMeta, pos: LivePosition, track: [number, number][]): void {
    const latLng: L.LatLngExpression = [pos.lat, pos.lon];

    let marker = this.satMarkers.get(meta.norad_id);
    if (!marker) {
      marker = L.marker(latLng, { icon: satIcon(meta.color) }).addTo(this.map);
      this.satMarkers.set(meta.norad_id, marker);
    } else {
      marker.setLatLng(latLng);
    }
    marker.bindTooltip(this.tooltipHtml(meta, pos), { direction: "top", className: "sat-tooltip", offset: [0, -8] });

    let footprint = this.satFootprints.get(meta.norad_id);
    const radiusM = footprintRadiusKm(pos.altKm) * 1000;
    if (!footprint) {
      footprint = L.circle(latLng, {
        radius: radiusM,
        color: meta.color,
        weight: 1,
        fillColor: meta.color,
        fillOpacity: 0.04,
        opacity: 0.3,
      }).addTo(this.map);
      this.satFootprints.set(meta.norad_id, footprint);
    } else {
      footprint.setLatLng(latLng);
      footprint.setRadius(radiusM);
    }

    let poly = this.satTracks.get(meta.norad_id);
    const splitTrack = this.splitAntimeridian(track);
    if (!poly) {
      poly = L.polyline(splitTrack, { color: meta.color, weight: 1.5, opacity: 0.7, dashArray: "1 6" }).addTo(this.map);
      this.satTracks.set(meta.norad_id, poly);
    } else {
      poly.setLatLngs(splitTrack);
    }
  }

  removeSatellite(noradId: number): void {
    this.satMarkers.get(noradId)?.remove();
    this.satMarkers.delete(noradId);
    this.satTracks.get(noradId)?.remove();
    this.satTracks.delete(noradId);
    this.satFootprints.get(noradId)?.remove();
    this.satFootprints.delete(noradId);
  }

  private tooltipHtml(meta: SatelliteMeta, pos: LivePosition): string {
    const elevLine =
      pos.elevation !== null
        ? `<div>El ${pos.elevation.toFixed(1)}&deg; / Az ${pos.azimuth!.toFixed(1)}&deg;${pos.visible ? " &mdash; above horizon" : ""}</div>`
        : "";
    return `<div class="sat-tooltip-inner"><strong>${meta.short_name}</strong>
      <div>${pos.lat.toFixed(2)}&deg;, ${pos.lon.toFixed(2)}&deg; &middot; ${pos.altKm.toFixed(0)} km</div>
      ${elevLine}</div>`;
  }

  // Naively split a ground track where it crosses the +/-180 meridian so
  // Leaflet doesn't draw a line straight across the map.
  private splitAntimeridian(track: [number, number][]): L.LatLngExpression[] {
    if (track.length < 2) return track;
    const out: L.LatLngExpression[] = [];
    for (let i = 0; i < track.length; i++) {
      out.push(track[i]);
      const next = track[i + 1];
      if (next && Math.abs(next[1] - track[i][1]) > 180) {
        out.push([track[i][0], next[1] > 0 ? -180 : 180]);
      }
    }
    return out;
  }

  /** Draw the trajectory for a specific pass on the map.
   *  Returns the polyline layer so the caller can remove it if needed. */
  drawPassTrajectory(
    sat: TrackedSat,
    pass: PassEvent,
    color: string
  ): L.LayerGroup {
    const aos = new Date(pass.aos);
    const los = new Date(pass.los);
    const totalMs = los.getTime() - aos.getTime();
    const steps = Math.max(50, Math.min(200, Math.floor(totalMs / 10000)));
    const points: [number, number][] = [];

    for (let i = 0; i <= steps; i++) {
      const t = new Date(aos.getTime() + (totalMs * i) / steps);
      const pos = propagate(sat, t);
      if (!pos) continue;
      points.push([pos.lat, pos.lon]);
    }

    const trajectory = L.layerGroup().addTo(this.map);
    if (points.length >= 2) {
      const splitTrack = this.splitAntimeridian(points);
      L.polyline(splitTrack, {
        color,
        weight: 3,
        opacity: 1,
        dashArray: "8 5",
      }).addTo(trajectory);

      // Passes can occur far from the observer. Move the viewport to the
      // selected pass so the trajectory is immediately visible after a row
      // is clicked, rather than leaving it outside the current map view.
      this.map.fitBounds(L.latLngBounds(points), {
        padding: [32, 32],
        maxZoom: 4,
        animate: false,
      });
    }

    // Add AOS/LOS markers
    const aosPos = propagate(sat, aos);
    const losPos = propagate(sat, los);
    if (aosPos) {
      L.circleMarker([aosPos.lat, aosPos.lon], {
        radius: 5,
        color,
        fillColor: color,
        fillOpacity: 1,
        weight: 2,
      }).addTo(trajectory).bindTooltip(`AOS ${aos.toLocaleTimeString()}`, { direction: "top" });
    }
    if (losPos) {
      L.circleMarker([losPos.lat, losPos.lon], {
        radius: 5,
        color,
        fillColor: "#ef4444",
        fillOpacity: 1,
        weight: 2,
      }).addTo(trajectory).bindTooltip(`LOS ${los.toLocaleTimeString()}`, { direction: "top" });
    }

    return trajectory;
  }

  /** Remove a pass trajectory polyline from the map. */
  removePassTrajectory(trajectory: L.LayerGroup): void {
    trajectory.remove();
  }
}
