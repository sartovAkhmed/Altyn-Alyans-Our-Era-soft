import { useTranslation } from 'react-i18next'
import { Card, ErrorBox, Loading } from '@/brand/components'
import { formatDate } from './format'
import { useMyBed } from './hooks'
import { MyBed3D } from './MyBed3D'
import type { Person } from './types'

function PersonLine({ p }: { p: Person }) {
  return (
    <div style={{ padding: '6px 0' }}>
      {p.full_name} {p.department && <span className="muted">· {p.department}</span>}
    </div>
  )
}

export default function MyBed() {
  const { t, i18n } = useTranslation('worker')
  const q = useMyBed()
  if (q.isLoading) return <Loading />
  if (q.error && !q.data) return <ErrorBox error={q.error} />
  const bed = q.data
  const stay = bed?.stay
  return (
    <div className="col" style={{ gap: 16 }}>
      <h1 style={{ margin: 0 }}>{t('bed.title')}</h1>
      {!stay && <div className="alert">{t('bed.none')}</div>}
      {stay && (
        <Card>
          <div className="caps" style={{ fontSize: 14 }}>{t('bed.bed')}</div>
          <div style={{ fontSize: 48, fontWeight: 300, lineHeight: 1.1 }}>{stay.bed.code}</div>
          <div style={{ marginTop: 8 }}>{t('bed.room')}: <b>{stay.bed.room_code}</b></div>
          <div>{t('bed.building')}: <b>{stay.bed.building_code}</b></div>
          <div className="muted" style={{ marginTop: 8 }}>
            {formatDate(stay.date_from, i18n.language)} — {formatDate(stay.date_to, i18n.language)}
          </div>
          {stay.status === 'proposed' && <div style={{ color: 'var(--c-orange)', marginTop: 8 }}>{t('bed.proposed')}</div>}
        </Card>
      )}
      {stay && <MyBed3D />}
      {bed?.partner && (
        <Card title={t('bed.partner')}>
          <PersonLine p={bed.partner} />
        </Card>
      )}
      {bed && bed.roommates.length > 0 && (
        <Card title={t('bed.roommates')}>
          {bed.roommates.map((p) => <PersonLine key={p.id} p={p} />)}
        </Card>
      )}
      {bed?.next_stay && (
        <Card title={t('bed.next')}>
          <div><b>{bed.next_stay.bed.code}</b> · {bed.next_stay.bed.room_code}, {bed.next_stay.bed.building_code}</div>
          <div className="muted">{formatDate(bed.next_stay.date_from, i18n.language)} — {formatDate(bed.next_stay.date_to, i18n.language)}</div>
        </Card>
      )}
    </div>
  )
}
