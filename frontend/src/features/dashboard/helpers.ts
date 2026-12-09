import type { DashboardData } from './api'

/** Percent 0..100, safe for zero totals. */
export function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0
}

/** Share of no-shows among all booked-and-closed sport visits. */
export function noShowShare(weekly: DashboardData['sport_weekly']): { attended: number; noShow: number; share: number } {
  const attended = weekly.reduce((s, w) => s + w.attended, 0)
  const noShow = weekly.reduce((s, w) => s + w.no_show, 0)
  return { attended, noShow, share: percent(noShow, attended + noShow) }
}

/** Import funnel: uploaded -> allocated -> pending, as chart rows. */
export function funnelRows(f: DashboardData['import_funnel'], labels: { uploaded: string; allocated: string; pending: string }) {
  return [
    { name: labels.uploaded, value: f.uploaded },
    { name: labels.allocated, value: f.allocated },
    { name: labels.pending, value: f.pending },
  ]
}

/** Group occupancy rows by camp. */
export function groupByCamp(rows: DashboardData['occupancy']) {
  const map = new Map<string, DashboardData['occupancy']>()
  for (const r of rows) map.set(r.camp, [...(map.get(r.camp) ?? []), r])
  return [...map.entries()].map(([camp, buildings]) => {
    const beds = buildings.reduce((s, b) => s + b.beds, 0)
    const occupied = buildings.reduce((s, b) => s + b.occupied, 0)
    return { camp, buildings, beds, occupied, percent: percent(occupied, beds) }
  })
}

/** Short day label "12.12" from an ISO date. */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split('-')
  return d && m ? `${d}.${m}` : iso
}
