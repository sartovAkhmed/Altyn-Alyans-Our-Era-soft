// Day-grouped feed used by «Журнал» and «Уведомления»: a day caption, then rows with time on the left.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

export function useDayLabel() {
  const { t, i18n } = useTranslation('common')
  return (d: Date) => {
    const now = new Date()
    const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
    if (dayKey(d) === dayKey(now)) return t('today')
    if (dayKey(d) === dayKey(y)) return t('yesterday')
    return d.toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', weekday: 'short' })
  }
}

export function groupByDay<T>(items: T[], at: (x: T) => string): { key: string; date: Date; items: T[] }[] {
  const out: { key: string; date: Date; items: T[] }[] = []
  for (const it of items) {
    const d = new Date(at(it))
    const k = dayKey(d)
    const last = out[out.length - 1]
    if (last && last.key === k) last.items.push(it)
    else out.push({ key: k, date: d, items: [it] })
  }
  return out
}

export function FeedDay({ label, count, children }: { label: ReactNode; count?: number; children: ReactNode }) {
  return (
    <section className="feed-day">
      <h2 className="feed-day-title">{label}{count != null && <span>{count}</span>}</h2>
      <div className="feed-list">{children}</div>
    </section>
  )
}
