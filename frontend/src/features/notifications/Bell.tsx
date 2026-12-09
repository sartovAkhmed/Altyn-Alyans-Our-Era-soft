import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/app/auth'
import { useMarkRead, useNotifications, useReadAll } from './api'
import { notificationLink, notificationText } from './format'

export default function Bell() {
  const { t } = useTranslation('notifications')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { me } = useAuth()
  const q = useNotifications(true, true)
  const mark = useMarkRead()
  const readAll = useReadAll()
  const items = q.data ?? []

  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="btn btn-ghost btn-sm" aria-label={t('title')} onClick={() => setOpen((v) => !v)} style={{ position: 'relative' }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {items.length > 0 && (
          <span className="badge badge-orange" style={{ position: 'absolute', top: -4, right: -4 }}>
            {items.length > 99 ? '99+' : items.length}
          </span>
        )}
      </button>
      {open && (
        <div className="card" style={{ position: 'absolute', right: 0, top: 40, width: 360, maxHeight: 440, overflow: 'auto', zIndex: 50, boxShadow: '0 8px 24px #0000002a' }}>
          <div className="row" style={{ marginBottom: 8 }}>
            <div className="caps grow">{t('title')}</div>
            {items.length > 0 && (
              <button className="btn btn-ghost btn-sm" onClick={() => readAll.mutate()}>
                {t('readAll')}
              </button>
            )}
          </div>
          {items.length === 0 && <div className="muted">{t('none')}</div>}
          {items.map((n) => {
            const link = notificationLink(n, me?.role)
            return (
              <button
                key={n.id}
                className="btn btn-ghost"
                style={{ display: 'block', textAlign: 'left', width: '100%', height: 'auto', padding: '8px 4px', borderBottom: '1px solid var(--c-bed-free)', borderRadius: 0 }}
                onClick={() => {
                  mark.mutate(n.id)
                  setOpen(false)
                  if (link) navigate(link)
                }}
              >
                <div style={{ fontWeight: 400 }}>{notificationText(t, n)}</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {new Date(n.created_at).toLocaleString()}
                </div>
              </button>
            )
          })}
          <div style={{ marginTop: 8 }}>
            <Link to="/notifications" onClick={() => setOpen(false)}>
              {t('all')}
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
