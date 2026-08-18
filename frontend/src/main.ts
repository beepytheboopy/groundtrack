import { api } from "./api";
import { LiveMap } from "./map";
import { buildSatrec, groundTrack, propagate } from "./propagate";
import type { TrackedSat } from "./propagate";
import { renderPassesTable } from "./passesPanel";
import { SkyPlot } from "./skyplot";
import { guessTimeZone, tzAbbrev } from "./tz";
import type { Observer, PassEvent, PassesResponse, SatelliteMeta } from "./types";

const DEFAULT_OBSERVER: Observer = {
  lat: 40.7128,
  lon: -74.006,
  altMeters: 10,
  label: "New York, US",
  tz: guessTimeZone(40.7128, -74.006),
};
const LIVE_TICK_MS = 1000;
const GROUND_TRACK_MINUTES = 100; // ~ one LEO orbit

class Dashboard {
  private liveMap = new LiveMap("live-map");
  private skyPlot = new SkyPlot("sky-plot-canvas");
  private satMetaById = new Map<number, SatelliteMeta>();
  private tracked = new Map<number, TrackedSat>();
  private observer: Observer = { ...DEFAULT_OBSERVER };
  private selectedIds = new Set<number>();
  private selectedSkyPlot: { sat: TrackedSat; pass: PassEvent; color: string } | null = null;
  private passTrajectory: L.LayerGroup | null = null;

  async init(): Promise<void> {
    const { satellites } = await api.satellites();
    satellites.forEach((s) => this.satMetaById.set(s.norad_id, s));

    this.renderSatelliteList(satellites);
    this.bindObserverForm();
    this.liveMap.setObserver(this.observer);
    this.liveMap.centerOnObserver(this.observer, 3);

    // Select the two most commonly used APT birds by default so the
    // dashboard isn't empty on first load.
    const defaults = satellites.filter((s) => ["METEOR-M2 3", "NOAA-19"].includes(s.name));
    for (const s of defaults) await this.toggleSatellite(s.norad_id, true);

    this.startLiveLoop();
    document.getElementById("calculate-passes-btn")!.addEventListener("click", () => this.calculatePasses());
    window.addEventListener("resize", () => this.redrawSkyPlot());
  }

  private renderSatelliteList(satellites: SatelliteMeta[]): void {
    const list = document.getElementById("satellite-list")!;
    list.innerHTML = "";
    for (const sat of satellites) {
      const item = document.createElement("label");
      item.className = "sat-item";
      item.style.setProperty("--sat-color", sat.color);
      item.innerHTML = `
        <input type="checkbox" data-norad="${sat.norad_id}" />
        <span class="sat-item-dot"></span>
        <span class="sat-item-name">${sat.short_name}</span>
        <span class="sat-item-meta">${sat.downlink_mhz.toFixed(3)} MHz &middot; ${sat.downlink_mode}</span>
      `;
      const checkbox = item.querySelector("input")!;
      checkbox.addEventListener("change", () => this.toggleSatellite(sat.norad_id, checkbox.checked));
      list.appendChild(item);
    }
  }

  private async toggleSatellite(noradId: number, enabled: boolean): Promise<void> {
    const checkbox = document.querySelector<HTMLInputElement>(`input[data-norad="${noradId}"]`);
    if (checkbox) checkbox.checked = enabled;

    if (!enabled) {
      this.selectedIds.delete(noradId);
      this.tracked.delete(noradId);
      this.liveMap.removeSatellite(noradId);
      this.setStatus("");
      return;
    }

    this.selectedIds.add(noradId);
    this.setStatus(`Fetching TLE for ${this.satMetaById.get(noradId)?.short_name ?? noradId}...`);
    try {
      const tle = await api.tle(noradId);
      this.tracked.set(noradId, buildSatrec(noradId, tle.line1, tle.line2));
      this.setStatus(tle.stale ? `Using cached TLE (upstream unreachable) for ${tle.name}` : "");
    } catch (err) {
      this.setStatus(`Could not load TLE for NORAD ${noradId}: ${(err as Error).message}`, true);
      this.selectedIds.delete(noradId);
      if (checkbox) checkbox.checked = false;
    }
  }

  private setStatus(message: string, isError = false): void {
    const el = document.getElementById("status-line")!;
    el.textContent = message;
    el.classList.toggle("status-error", isError);
  }

  private bindObserverForm(): void {
    const latInput = document.getElementById("observer-lat") as HTMLInputElement;
    const lonInput = document.getElementById("observer-lon") as HTMLInputElement;
    const altInput = document.getElementById("observer-alt") as HTMLInputElement;
    const labelInput = document.getElementById("observer-label") as HTMLInputElement;
    latInput.value = String(this.observer.lat);
    lonInput.value = String(this.observer.lon);
    altInput.value = String(this.observer.altMeters);
    labelInput.value = this.observer.label;

    const apply = () => {
      const lat = parseFloat(latInput.value);
      const lon = parseFloat(lonInput.value);
      const alt = parseFloat(altInput.value) || 0;
      if (Number.isNaN(lat) || Number.isNaN(lon)) return;
      this.observer = {
        lat,
        lon,
        altMeters: alt,
        label: labelInput.value || "Ground station",
        tz: guessTimeZone(lat, lon),
      };
      this.liveMap.setObserver(this.observer);
      this.setStatus(`Ground station set — local times shown in ${this.observer.tz}.`);
      // Any previously-computed passes were for the old location; prompt a refresh.
      const panel = document.getElementById("passes-panel");
      if (panel && panel.querySelector(".passes-table")) {
        panel.innerHTML = `<div class="empty-state">Location changed — click "Calculate passes" to recompute for ${this.observer.label}.</div>`;
      }
    };
    [latInput, lonInput, altInput, labelInput].forEach((el) => el.addEventListener("change", apply));

    document.getElementById("locate-me-btn")!.addEventListener("click", () => {
      if (!navigator.geolocation) {
        this.setStatus("Geolocation isn't available in this browser.", true);
        return;
      }
      this.setStatus("Requesting location…");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          latInput.value = pos.coords.latitude.toFixed(4);
          lonInput.value = pos.coords.longitude.toFixed(4);
          altInput.value = String(Math.max(0, Math.round(pos.coords.altitude ?? 0)));
          labelInput.value = "My location";
          apply();
          this.liveMap.centerOnObserver(this.observer, 5);
        },
        (err) => {
          // The browser's own provider failed (common on Linux with no
          // Geoclue/network-location backend). Fall back to coarse
          // IP-based geolocation so the button still does something useful.
          const reason = err?.message || `code ${err?.code ?? "unknown"}`;
          this.setStatus(`Precise location unavailable (${reason}) — trying IP lookup…`);
          this.locateByIp(latInput, lonInput, altInput, labelInput, apply, reason);
        },
        { timeout: 8000 }
      );
    });

    document.getElementById("recenter-btn")!.addEventListener("click", () => {
      this.liveMap.centerOnObserver(this.observer, 4);
    });
  }

  /** Coarse city-level fallback via public IP-geolocation services, used
   * when navigator.geolocation fails (no GPS/WiFi backend on the host).
   * Tries each provider in order until one returns coordinates. */
  private async locateByIp(
    latInput: HTMLInputElement,
    lonInput: HTMLInputElement,
    altInput: HTMLInputElement,
    labelInput: HTMLInputElement,
    apply: () => void,
    originalReason: string
  ): Promise<void> {
    const providers: { url: string; parse: (d: any) => { lat: number; lon: number; label: string } | null }[] = [
      {
        url: "https://ipapi.co/json/",
        parse: (d) =>
          typeof d.latitude === "number" && typeof d.longitude === "number"
            ? { lat: d.latitude, lon: d.longitude, label: [d.city, d.country_name].filter(Boolean).join(", ") }
            : null,
      },
      {
        url: "http://ip-api.com/json/?fields=status,country,city,lat,lon",
        parse: (d) =>
          d.status === "success" && typeof d.lat === "number" && typeof d.lon === "number"
            ? { lat: d.lat, lon: d.lon, label: [d.city, d.country].filter(Boolean).join(", ") }
            : null,
      },
    ];

    for (const p of providers) {
      try {
        const res = await fetch(p.url, { headers: { Accept: "application/json" } });
        if (!res.ok) continue;
        const hit = p.parse(await res.json());
        if (!hit) continue;
        latInput.value = hit.lat.toFixed(4);
        lonInput.value = hit.lon.toFixed(4);
        altInput.value = "0";
        labelInput.value = hit.label || "IP location";
        apply();
        this.liveMap.centerOnObserver(this.observer, 5);
        this.setStatus(`Precise location failed (${originalReason}); using approximate IP location instead.`);
        return;
      } catch {
        // try next provider
      }
    }
    this.setStatus(
      `Could not determine location: precise failed (${originalReason}) and IP lookup was unreachable. Enter lat/lon manually.`,
      true
    );
  }

  private startLiveLoop(): void {
    const tick = () => {
      const now = new Date();
      for (const noradId of this.selectedIds) {
        const sat = this.tracked.get(noradId);
        const meta = this.satMetaById.get(noradId);
        if (!sat || !meta) continue;
        const pos = propagate(sat, now, this.observer);
        if (!pos) continue;
        const track = groundTrack(sat, now, GROUND_TRACK_MINUTES);
        this.liveMap.upsertSatellite(meta, pos, track);
      }
      this.updateClock(now);
      requestAnimationFrame(() => setTimeout(tick, LIVE_TICK_MS));
    };
    tick();
  }

  private updateClock(now: Date): void {
    const el = document.getElementById("utc-clock");
    if (!el) return;
    const utc = now.toISOString().slice(0, 19).replace("T", " ") + " UTC";
    let local: string;
    try {
      local =
        now.toLocaleString("en-GB", {
          timeZone: this.observer.tz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        }) + ` ${tzAbbrev(this.observer.tz, now)}`;
    } catch {
      local = `${this.observer.tz} (invalid tz)`;
    }
    el.textContent = `${local}  ·  ${utc}`;
  }

  private async calculatePasses(): Promise<void> {
    const minElevation = parseFloat((document.getElementById("min-elevation") as HTMLInputElement).value) || 10;
    const days = parseFloat((document.getElementById("days-ahead") as HTMLInputElement).value) || 5;
    const panel = document.getElementById("passes-panel")!;

    if (this.selectedIds.size === 0) {
      panel.innerHTML = `<div class="empty-state">Select at least one satellite to calculate passes.</div>`;
      return;
    }

    // Clear any existing pass trajectory
    if (this.passTrajectory) {
      this.liveMap.removePassTrajectory(this.passTrajectory);
      this.passTrajectory = null;
    }
    this.selectedSkyPlot = null;
    this.skyPlot.drawEmpty();

    panel.innerHTML = `<div class="empty-state">Calculating passes&hellip;</div>`;
    const button = document.getElementById("calculate-passes-btn") as HTMLButtonElement;
    button.disabled = true;

    try {
      const results: PassesResponse[] = await Promise.all(
        [...this.selectedIds].map((noradId) =>
          api.passes({ noradId, lat: this.observer.lat, lon: this.observer.lon, altMeters: this.observer.altMeters, days, minElevation })
        )
      );
      renderPassesTable(panel, results, this.satMetaById, (noradId, pass) => this.showSkyPlot(noradId, pass), this.observer.tz);
    } catch (err) {
      panel.innerHTML = `<div class="empty-state status-error">${(err as Error).message}</div>`;
    } finally {
      button.disabled = false;
    }
  }

  private showSkyPlot(noradId: number, pass: PassEvent): void {
    const sat = this.tracked.get(noradId);
    const meta = this.satMetaById.get(noradId);
    if (!sat || !meta) return;
    this.selectedSkyPlot = { sat, pass, color: meta.color };
    this.skyPlot.render(sat, pass, this.observer, meta.color);
    
    // Draw the pass trajectory on the map
    if (this.passTrajectory) {
      this.liveMap.removePassTrajectory(this.passTrajectory);
    }
    this.passTrajectory = this.liveMap.drawPassTrajectory(sat, pass, meta.color);
    
    document.getElementById("sky-plot-title")!.textContent = `${meta.short_name} \u2014 ${new Date(pass.aos).toLocaleTimeString(undefined, { timeZone: this.observer.tz })} pass`;
  }

  private redrawSkyPlot(): void {
    if (!this.selectedSkyPlot) return;
    const { sat, pass, color } = this.selectedSkyPlot;
    this.skyPlot.render(sat, pass, this.observer, color);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  new Dashboard().init().catch((err) => {
    console.error(err);
    document.getElementById("status-line")!.textContent = `Startup error: ${(err as Error).message}`;
  });
});
