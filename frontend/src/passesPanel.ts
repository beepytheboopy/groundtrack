import type { PassEvent, PassesResponse, SatelliteMeta } from "./types";

export interface PassRow {
  satMeta: SatelliteMeta;
  pass: PassEvent;
}

function fmtTime(iso: string, timeZone?: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

function countdown(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return "now";
  const totalMin = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function elevationClass(elev: number): string {
  if (elev >= 60) return "elev-excellent";
  if (elev >= 30) return "elev-good";
  return "elev-marginal";
}

export function renderPassesTable(
  container: HTMLElement,
  results: PassesResponse[],
  satMetaById: Map<number, SatelliteMeta>,
  onSelect: (noradId: number, pass: PassEvent) => void,
  timeZone?: string
): void {
  container.innerHTML = "";

  const rows: PassRow[] = [];
  for (const r of results) {
    const meta = satMetaById.get(r.norad_id);
    if (!meta) continue;
    for (const p of r.passes) rows.push({ satMeta: meta, pass: p });
  }
  rows.sort((a, b) => new Date(a.pass.aos).getTime() - new Date(b.pass.aos).getTime());

  if (rows.length === 0) {
    container.innerHTML = `<div class="empty-state">No passes above the minimum elevation in the selected window. Try lowering the minimum elevation or selecting more satellites.</div>`;
    return;
  }

  const table = document.createElement("table");
  table.className = "passes-table";
  table.innerHTML = `
    <thead>
      <tr>
        <th>Satellite</th>
        <th>AOS${timeZone ? ` (${timeZone.split("/").pop()?.replace("_", " ")})` : " (local)"}</th>
        <th>In</th>
        <th>Duration</th>
        <th>Max El.</th>
        <th>Az In &rarr; Out</th>
      </tr>
    </thead>
    <tbody></tbody>
  `;
  const tbody = table.querySelector("tbody")!;

  for (const row of rows) {
    const tr = document.createElement("tr");
    tr.className = "pass-row";
    tr.style.setProperty("--row-color", row.satMeta.color);
    tr.innerHTML = `
      <td><span class="sat-swatch" style="background:${row.satMeta.color}"></span>${row.satMeta.short_name}</td>
      <td>${fmtTime(row.pass.aos, timeZone)}</td>
      <td class="countdown">${countdown(row.pass.aos)}</td>
      <td>${fmtDuration(row.pass.duration_seconds)}</td>
      <td><span class="elev-pill ${elevationClass(row.pass.max_elevation_deg)}">${row.pass.max_elevation_deg.toFixed(0)}&deg;</span></td>
      <td>${row.pass.aos_azimuth_deg.toFixed(0)}&deg; &rarr; ${row.pass.los_azimuth_deg.toFixed(0)}&deg;</td>
    `;
    tr.addEventListener("click", () => {
      container.querySelectorAll(".pass-row.selected").forEach((el) => el.classList.remove("selected"));
      tr.classList.add("selected");
      onSelect(row.satMeta.norad_id, row.pass);
    });
    tbody.appendChild(tr);
  }

  container.appendChild(table);

  // Auto-select the soonest pass so the sky plot has something to show.
  const firstRow = table.querySelector(".pass-row") as HTMLTableRowElement | null;
  firstRow?.click();
}
