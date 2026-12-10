// Pure layout of a whole camp: every building's 3D model placed on one site plan. No React, no three.js.
// Buildings have no coordinates in the data, so they are laid out in rows by code, like barracks on a site.
import type { Building3D } from './model'

export type CampBuilding = { id: number; code: string; name?: string; model: Building3D }
export type PlacedBuilding = CampBuilding & { x: number; z: number }
export type CampLayout = { buildings: PlacedBuilding[]; width: number; depth: number; beds: number; busyBeds: number; freeBeds: number }

/** Gap between buildings in scene units (one room ≈ 1 unit). */
export const STREET = 2.2

export function campLayout(list: CampBuilding[]): CampLayout {
  const sorted = [...list].sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true }))
  // Up to three buildings in one column; more → two columns, so the site stays roughly square.
  const cols = sorted.length <= 3 ? 1 : 2
  const rows = Math.ceil(sorted.length / cols)
  const colW = Math.max(1, ...sorted.map((b) => b.model.width)) + STREET
  const rowD = Math.max(1, ...sorted.map((b) => b.model.depth)) + STREET
  const width = cols * colW - STREET
  const depth = rows * rowD - STREET
  const buildings = sorted.map((b, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    return { ...b, x: -width / 2 + col * colW + (colW - STREET) / 2, z: -depth / 2 + row * rowD + (rowD - STREET) / 2 }
  })
  const sum = (k: 'beds' | 'busyBeds' | 'freeBeds') => sorted.reduce((s, b) => s + b.model[k], 0)
  return { buildings, width, depth, beds: sum('beds'), busyBeds: sum('busyBeds'), freeBeds: sum('freeBeds') }
}

/** Code for a new room on a floor: the next number after the highest one (П1-219 → П1-220), else the fallback. */
export function nextRoomCode(codes: string[], fallback: string): string {
  const nums = codes.map((c) => /^(.*?)(\d+)$/.exec(c)).filter(Boolean) as RegExpExecArray[]
  if (!nums.length) return fallback
  const last = nums.reduce((a, x) => (Number(x[2]) > Number(a[2]) ? x : a))
  let n = Number(last[2]) + 1
  let code = `${last[1]}${String(n).padStart(last[2].length, '0')}`
  while (codes.includes(code)) code = `${last[1]}${String(++n).padStart(last[2].length, '0')}`
  return code
}
