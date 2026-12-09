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
      <div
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
        style={{
          border: `2px dashed ${drag ? 'var(--c-orange)' : 'var(--c-light)'}`,
          background: drag ? 'var(--c-bed-free)' : 'var(--c-white)',
          borderRadius: 'var(--r-lg)',
          padding: 40,
          textAlign: 'center',
          marginBottom: 16,
        }}
      >
        <div style={{ fontSize: 20, fontWeight: 300, marginBottom: 8 }}>{t('dropHere')}</div>
        <div className="muted" style={{ marginBottom: 16 }}>{t('dropHint')}</div>
        <input ref={input} type="file" accept=".xlsx" hidden onChange={(e) => send(e.target.files?.[0])} />
        <Button size="lg" loading={upload.isPending} onClick={() => input.current?.click()}>
          {t('choose')}
        </Button>
      </div>
      <ErrorBox error={upload.error} />

      <h2 style={{ marginTop: 24 }}>{t('history')}</h2>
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
                    <Link to={`/imports/${b.id}`}>{b.file_name}</Link> {b.is_repeat && <Badge tone="yellow">{t('repeat')}</Badge>}
                  </td>
                  <td>{b.shift_date ?? '—'}</td>
                  <td>{new Date(b.uploaded_at).toLocaleString()}</td>
                  <td>
                    <Badge tone={b.status === 'applied' ? 'norm' : b.status === 'rejected' ? 'alarm' : undefined}>{t(`statuses.${b.status}`)}</Badge>
                  </td>
                  <td>{b.stats.arrival}</td>
                  <td>{b.stats.departure}</td>
                  <td>{b.stats.errors}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  )
}
