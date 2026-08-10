import type { TrackedSat } from "./propagate";
import { propagate } from "./propagate";
import type { Observer, PassEvent } from "./types";

/** Renders a classic ground-station polar plot: azimuth around the rim,
 * elevation from 90deg (zenith, center) down to 0deg (horizon, edge).
 * This is the same chart hams and satellite operators use to plan
 * antenna pointing for a pass. */
export class SkyPlot {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(canvasId: string) {
    this.canvas = document.getElementById(canvasId) as HTMLCanvasElement;
    this.ctx = this.canvas.getContext("2d")!;
    this.drawEmpty();
  }

  private get size() {
    const dpr = window.devicePixelRatio || 1;
    const cssSize = this.canvas.clientWidth || 280;
    if (this.canvas.width !== cssSize * dpr) {
      this.canvas.width = cssSize * dpr;
      this.canvas.height = cssSize * dpr;
      this.ctx.scale(dpr, dpr);
    }
    return cssSize;
  }

  private polarToXY(azimuthDeg: number, elevationDeg: number, cx: number, cy: number, r: number) {
    const radius = r * (1 - elevationDeg / 90);
    const theta = ((azimuthDeg - 90) * Math.PI) / 180; // 0deg az = up (north)
    return { x: cx + radius * Math.cos(theta), y: cy + radius * Math.sin(theta) };
  }

  drawEmpty(): void {
    const size = this.size;
    const ctx = this.ctx;
    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 22;
    ctx.clearRect(0, 0, size, size);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    ctx.fillStyle = "rgba(148, 163, 184, 0.55)";
    ctx.font = "10px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (const frac of [1, 2 / 3, 1 / 3]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    ["N", "E", "S", "W"].forEach((label, i) => {
      const az = i * 90;
      const p = this.polarToXY(az, -4, cx, cy, r);
      ctx.fillText(label, p.x, p.y);
    });

    ctx.fillStyle = "rgba(148, 163, 184, 0.3)";
    ctx.font = "9px 'IBM Plex Mono', monospace";
    ctx.fillText("no pass selected", cx, cy);
  }

  render(sat: TrackedSat, pass: PassEvent, observer: Observer, color: string): void {
    const size = this.size;
    const ctx = this.ctx;
    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 22;
    this.drawEmpty();

    const aos = new Date(pass.aos);
    const los = new Date(pass.los);
    const totalMs = los.getTime() - aos.getTime();
    const steps = Math.max(20, Math.min(200, Math.floor(totalMs / 5000)));

    const points: { x: number; y: number; elev: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = new Date(aos.getTime() + (totalMs * i) / steps);
      const pos = propagate(sat, t, observer);
      if (!pos || pos.elevation === null || pos.azimuth === null) continue;
      const elev = Math.max(0, pos.elevation);
      const p = this.polarToXY(pos.azimuth, elev, cx, cy, r);
      points.push({ ...p, elev });
    }

    if (points.length < 2) return;

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();

    // AOS / LOS markers
    ctx.fillStyle = color;
    [points[0], points[points.length - 1]].forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Culmination (max elevation) marker
    const peak = points.reduce((best, p) => (p.elev > best.elev ? p : best), points[0]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(peak.x, peak.y, 6, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(226, 232, 240, 0.85)";
    ctx.font = "10px 'IBM Plex Mono', monospace";
    ctx.textAlign = "left";
    ctx.fillText("AOS", points[0].x + 8, points[0].y);
    ctx.fillText("LOS", points[points.length - 1].x + 8, points[points.length - 1].y);
  }
}
