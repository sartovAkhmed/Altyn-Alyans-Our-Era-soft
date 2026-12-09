/** Drop empty filter values so the backend does not receive "" for dates. */
export function cleanFilters(f: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v !== null && v !== undefined && v !== false))
}

/** Keep only fields that exist in the report (templates may be saved for an older field set). */
export function validFields(selected: string[], available: { key: string }[]): string[] {
  const keys = new Set(available.map((a) => a.key))
  return selected.filter((s) => keys.has(s))
}
