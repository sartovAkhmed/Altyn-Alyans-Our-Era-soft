// Shared building blocks of the worker and guest screens (docs/design/Вахтовик.dc.html).
import { WorkerBell } from '@/features/notifications/WorkerBell'
import type { ReactNode } from 'react'
import { Logo } from '@/brand/components'
import type { PassPerson } from './types'

/** Black rounded header with the gradient logo, used by the Sport and Profile screens. */
export function WorkerTop({ title, children, bell = true }: { title: string; children?: ReactNode; bell?: boolean }) {
  return (
    <header className="worker-top">
      <div className="worker-top-row">
        <Logo variant="gradient" height={35} />
        <h1>{title}</h1>
        {bell && <WorkerBell />}
      </div>
      {children}
    </header>
  )
}

export function initials(name: string | undefined | null): string {
  return (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')
}

/** Short "до 20.12" style date for the pass; `key` is YYYY-MM-DD. */
export function shortDate(key: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, { timeZone: 'UTC', day: '2-digit', month: '2-digit' }).format(new Date(`${key}T12:00:00Z`))
}

/** Content of the QR code. There is no gate verification endpoint yet, so this is an identity string only. */
export function passPayload(me: PassPerson, bedCode: string): string {
  const id = me.type === 'guest' ? me.external_id : me.tab_number
  return `VAKHTA|${me.type === 'guest' ? 'G' : 'E'}|${id ?? me.id}|${bedCode}`
}
