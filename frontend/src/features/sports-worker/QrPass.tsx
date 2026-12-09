import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate } from 'react-router-dom'
import { Loading, Logo } from '@/brand/components'
import { useMyBed } from './hooks'
import { passPayload } from './ui'

/** Full-screen QR for the gate: black background, white card (docs/design, screen 4). */
export default function QrPass() {
  const { t } = useTranslation('worker')
  const q = useMyBed()
  const me = q.data?.me
  const bedCode = q.data?.stay?.bed.code
  const payload = me && bedCode ? passPayload(me, bedCode) : null
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    if (!payload) return
    let alive = true
    void QRCode.toDataURL(payload, { margin: 1, width: 540, errorCorrectionLevel: 'M' }).then((url) => alive && setSrc(url))
    return () => {
      alive = false
    }
  }, [payload])

  if (q.isLoading) return <Loading />
  if (!payload) return <Navigate to=".." relative="path" replace />
  const guest = me?.type === 'guest'
  return (
    <div className="worker-body" style={{ background: 'var(--c-black)', color: 'var(--c-white)', gap: 18, padding: '22px' }}>
      <div className="row" style={{ gap: 12 }}>
        <Logo variant="gradient" height={42} />
        <div className="grow" style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2 }}>
          <span style={{ fontSize: 18, fontWeight: 600 }}>{t('appName', { ns: 'common' })}</span>
          <span style={{ fontSize: 15, color: 'var(--c-light)' }}>{guest ? t('pass.guestPass') : t('pass.workerPass')}</span>
        </div>
        <Link to=".." relative="path" aria-label={t('qr.close')} style={{ width: 56, height: 56, borderRadius: 999, background: 'var(--c-dark)', color: 'var(--c-white)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
        </Link>
      </div>
      <div style={{ background: 'var(--c-white)', color: 'var(--c-black)', borderRadius: 28, padding: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
        {src ? <img src={src} alt={t('qr.title')} style={{ width: '100%', maxWidth: 300, aspectRatio: '1', imageRendering: 'pixelated' }} /> : <Loading />}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, textAlign: 'center' }}>
          <span style={{ fontSize: 22, fontWeight: 500 }}>{me?.full_name}</span>
          <span className="muted" style={{ fontSize: 18 }}>
            {guest ? me?.external_id : `${t('pass.tabNo')} ${me?.tab_number}`} · {bedCode}
          </span>
        </div>
      </div>
      <div className="grow" />
      <div style={{ color: 'var(--c-light)', textAlign: 'center', fontSize: 18 }}>{t('qr.hint')}</div>
    </div>
  )
}
