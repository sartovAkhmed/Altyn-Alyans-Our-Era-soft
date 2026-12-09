import type { Employee } from './api'

/** Names of fields edited manually (they are protected from silent import overwrite, Q9). */
export function overriddenFields(e: Pick<Employee, 'manual_overrides'>): string[] {
  return Object.keys(e.manual_overrides ?? {})
}

export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size))
}
