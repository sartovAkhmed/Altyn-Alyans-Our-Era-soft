export type DiffLine = { key: string; before: unknown; after: unknown; kind: 'added' | 'removed' | 'changed' }

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Field-level diff between the before/after snapshots of a journal entry (unchanged fields skipped). */
export function diffSnapshots(before: unknown, after: unknown): DiffLine[] {
  const b = isObj(before) ? before : before === null || before === undefined ? {} : { value: before }
  const a = isObj(after) ? after : after === null || after === undefined ? {} : { value: after }
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])]
  const out: DiffLine[] = []
  for (const key of keys) {
    const inB = key in b
    const inA = key in a
    if (inB && inA) {
      if (JSON.stringify(b[key]) !== JSON.stringify(a[key])) out.push({ key, before: b[key], after: a[key], kind: 'changed' })
    } else if (inA) out.push({ key, before: undefined, after: a[key], kind: 'added' })
    else out.push({ key, before: b[key], after: undefined, kind: 'removed' })
  }
  return out
}

export function formatDiffValue(v: unknown): string {
  if (v === undefined || v === null || v === '') return '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}
