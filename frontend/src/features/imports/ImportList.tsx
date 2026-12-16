import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { Badge, Button, Card, EmptyState, ErrorBox, Loading, PageHeader } from '@/brand/components'
import { useImports, useUpload } from './api'

export default function ImportList() {
  const { t } = useTranslation('imports')
  const navigate = useNavigate()
  const list = useImports()
  const upload = useUpload()
  const input = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)

  const send = (f?: File | null) => {
    if (!f) return
    upload.mutate(f, { onSuccess: (b) => navigate(`/imports/${b.id}`) })
  }

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <div className="imp-hero">
        <div
          className={`imp-drop ${drag ? 'drag' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            send(e.dataTransfer.files[0])
          }}
        >
          <div className="imp-file" aria-hidden>
            <div className="imp-sheet">{Array.from({ length: 5 }, (_, i) => <span key={i} />)}</div>
            <div className="imp-tabs"><b>{t('sheetArrival')}</b><b>{t('sheetDeparture')}</b></div>
          </div>
          <div className="imp-drop-text">
            <div className="imp-drop-title">{t('dropHere')}</div>
            <div className="muted">{t('dropHint')}</div>
          </div>
          <input ref={input} type="file" accept=".xlsx" hidden onChange={(e) => send(e.target.files?.[0])} />
          <Button size="lg" loading={upload.isPending} onClick={() => input.current?.click()}>
            {t('choose')}
          </Button>
        </div>
        <ol className="imp-steps">
          {(['check', 'propose', 'confirm'] as const).map((k) => (
            <li key={k}>
              <b>{t(`flow.${k}.title`)}</b>
              <span>{t(`flow.${k}.text`)}</span>
            </li>
          ))}
        </ol>
      </div>
      <ErrorBox error={upload.error} />

      <h2 className="imp-h2">{t('history')}</h2>
      <ErrorBox error={list.error} />
      {list.isLoading && <Loading />}
      {list.data?.length === 0 && <EmptyState>{t('noHistory')}</EmptyState>}
      {list.data && list.data.length > 0 && (
        <Card>
          <table className="table">
            <thead>
              <tr>
                <th>{t('file')}</th>
                <th>{t('shiftDate')}</th>
                <th>{t('uploadedAt')}</th>
                <th>{t('status')}</th>
                <th>{t('stats.arrival')}</th>
                <th>{t('stats.departure')}</th>
                <th>{t('stats.errors')}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link className="imp-name" to={`/imports/${b.id}`}><span className="imp-xls" aria-hidden>XLSX</span>{b.file_name}</Link> {b.is_repeat && <Badge tone="primary">{t('repeat')}</Badge>}
                  </td>
                  <td>{b.shift_date ?? '—'}</td>
                  <td>{new Date(b.uploaded_at).toLocaleString()}</td>
                  <td>
                    <Badge tone={b.status === 'applied' ? 'norm' : b.status === 'rejected' ? 'alarm' : undefined}>{t(`statuses.${b.status}`)}</Badge>
                  </td>
                  <td><span className="imp-n in">+{b.stats.arrival}</span></td>
                  <td><span className="imp-n out">−{b.stats.departure}</span></td>
                  <td><span className={`imp-n ${b.stats.errors ? 'err' : 'ok'}`}>{b.stats.errors}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  )
}
