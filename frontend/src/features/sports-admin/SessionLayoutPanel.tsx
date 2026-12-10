// Layout of one session (SP20) edited right in 3D by the instructor or a sport admin. Every draft change is
// checked by the server (dry run) and the result is shown before «Save»; team names (SP19) are renamed here too.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '@/api/client'
import { Button, ErrorBox, Loading } from '@/brand/components'
import { confirmDialog } from '@/brand/Confirm'
import type { Layout, SessionDetail } from '../sports-worker/types'
import { LayoutEditor3D } from './LayoutEditor3D'

type Draft = { layout: Layout | null; capacity: number }
type LayoutResult = { session: SessionDetail; check: { capacity: number; booked: number; seats: number }; saved: boolean }

const body = (tpl: string, d: Draft) => (tpl === 'cards' ? { capacity: d.capacity } : { layout: d.layout })

export function SessionLayoutPanel({ sessionId }: { sessionId: number }) {
  const { t } = useTranslation('sportsAdmin')
  const qc = useQueryClient()
  const key = ['sports', 'session-detail', sessionId]
  const detail = useQuery({ queryKey: key, queryFn: () => api.get<SessionDetail>(`sessions/${sessionId}`) })
  const [draft, setDraft] = useState<Draft | null>(null)
  const tpl = detail.data?.section.layout_template ?? 'cards'
  const check = useQuery({
    queryKey: ['sports', 'layout-check', sessionId, draft],
    queryFn: () => api.put<LayoutResult>(`sessions/${sessionId}/layout`, { ...body(tpl, draft!), dry_run: true }),
    enabled: !!draft && !!detail.data,
    retry: false,
  })
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['sports'] })
    void qc.invalidateQueries({ queryKey: ['instructor'] })
  }
  const save = useMutation({
    mutationFn: (d: Draft) => api.put<LayoutResult>(`sessions/${sessionId}/layout`, body(tpl, d)),
    onSuccess: (r) => {
      qc.setQueryData(key, r.session)
      setDraft(null)
      refresh()
    },
  })
  const rename = useMutation({
    mutationFn: ({ team, name }: { team: string; name: string }) => api.post<SessionDetail>(`sessions/${sessionId}/team-name`, { team, name }),
    onSuccess: (s) => {
      qc.setQueryData(key, s)
      refresh()
    },
  })

  if (detail.isLoading) return <Loading />
  if (!detail.data) return <ErrorBox error={detail.error} />
  const d = detail.data
  const cur: Draft = draft ?? { layout: d.layout ?? null, capacity: d.capacity }
  const err = check.error instanceof ApiError ? check.error : null
  const ok = !!draft && check.isSuccess
  const shrinks = ok && check.data.check.capacity < d.capacity

  const doSave = async () => {
    if (!draft) return
    if (shrinks && !(await confirmDialog({ title: t('ed.saveShrinkQ', { from: d.capacity, to: check.data!.check.capacity }), text: t('ed.saveShrinkText'), ok: t('save') }))) return
    save.mutate(draft)
  }

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row wrap" style={{ justifyContent: 'space-between' }}>
        <div className="muted">
          {d.layout_overridden ? t('ed.ownLayout') : t('ed.objectLayout')} · {t('ed.capacity', { booked: d.booked, capacity: d.capacity })}
        </div>
      </div>
      <LayoutEditor3D
        template={tpl}
        layout={cur.layout}
        capacity={cur.capacity}
        taken={d.taken_seats ?? []}
        booked={d.booked}
        names={d.team_names}
        onChange={(layout, capacity) => { setDraft({ layout, capacity }); save.reset() }}
        onRename={(team, name) => rename.mutate({ team, name })}
      />
      <ErrorBox error={rename.error} />
      {draft && (
        <div className={err ? 'layout-check bad' : 'layout-check'} role="status">
          {check.isFetching && t('ed.checking')}
          {!check.isFetching && err && <>{err.ruleCode ? `${err.ruleCode}: ` : ''}{err.message}</>}
          {!check.isFetching && ok && t('ed.checkOk', { capacity: check.data.check.capacity, booked: check.data.check.booked })}
        </div>
      )}
      <ErrorBox error={save.error} />
      <div className="row">
        <Button disabled={!ok || check.isFetching} loading={save.isPending} onClick={doSave}>{t('ed.save')}</Button>
        <Button variant="secondary" disabled={!draft} onClick={() => { setDraft(null); save.reset() }}>{t('ed.undo')}</Button>
        {save.isSuccess && <span className="text-norm">{t('ed.saved')}</span>}
      </div>
    </div>
  )
}
