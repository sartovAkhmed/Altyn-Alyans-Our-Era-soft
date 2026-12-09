import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, ErrorBox, Loading, PageHeader } from '@/brand/components'
import { colors } from '@/brand/tokens'
import { useAuth } from '@/app/auth'
import { actionLabel, objectLabel } from '@/features/audit/codes'
import { useCamps } from '@/features/structure/api'
import { useDashboard } from './api'
import { funnelRows, groupByCamp, noShowShare, percent, shortDate } from './helpers'
import { HowItWorks, useHowItWorks } from './HowItWorks'

function Bar100({ value, tone = colors.yellow }: { value: number; tone?: string }) {
  return (
    <div style={{ background: colors.bedFree, borderRadius: 6, height: 10, overflow: 'hidden' }}>
      <div style={{ width: `${Math.min(100, value)}%`, background: value >= 95 ? colors.alarm : tone, height: '100%' }} />
    </div>
  )
}

export default function DashboardPage() {
  const { t, i18n } = useTranslation('dashboard')
  const navigate = useNavigate()
  const [camp, setCamp] = useState<number | undefined>()
  const camps = useCamps()
  const q = useDashboard(camp)
  const d = q.data

  const { me } = useAuth()
  const how = useHowItWorks()
  const housing = me?.role === 'superadmin' || me?.role === 'commandant'
  const multiCamp = (camps.data?.length ?? 0) > 1
  const ns = d ? noShowShare(d.sport_weekly) : null
  const sportEmpty = !ns || ns.attended + ns.noShow === 0
  const funnelEmpty = !d || d.import_funnel.uploaded + d.import_funnel.allocated + d.import_funnel.pending === 0
  const empty = (title: string, hint: string) => (
    <div className="chart-empty">
      <strong>{title}</strong>
      <span>{hint}</span>
    </div>
  )

  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <div className="row">
          {housing && how.hidden && <button type="button" className="btn btn-secondary btn-sm" onClick={how.show}>{t('how.show')}</button>}
          {multiCamp && <select className="select" style={{ width: 'auto' }} value={camp ?? ''} onChange={(e) => setCamp(e.target.value ? Number(e.target.value) : undefined)} aria-label={t('common:camp')}>
            <option value="">{t('allCamps')}</option>
            {camps.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>}
          </div>
        }
      />
      {housing && !how.hidden && <div style={{ marginBottom: 16 }}><HowItWorks onHide={how.hide} /></div>}
      <ErrorBox error={q.error} />
      {q.isLoading && <Loading />}
      {d && (
        <div className="col" style={{ gap: 16 }}>
          <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))' }}>
            <Card title={t('occupancy')} onClick={() => navigate('/floor-map')}>
              {groupByCamp(d.occupancy).map((c) => (
                <div key={c.camp} style={{ marginBottom: 12 }}>
                  <div className="row">
                    <b className="grow">{c.camp}</b>
                    <span>{c.occupied} / {c.beds} ({c.percent}%)</span>
                  </div>
                  <Bar100 value={c.percent} />
                  {c.buildings.map((b) => (
                    <div key={b.building} className="row" style={{ marginTop: 6, fontSize: 13 }}>
                      <span style={{ width: 72 }}>{b.building}</span>
                      <div className="grow">
                        <Bar100 value={percent(b.occupied, b.beds)} tone={colors.orange} />
                      </div>
                      <span className="muted" style={{ width: 84, textAlign: 'right' }}>{t('freeN', { n: b.free })}</span>
                    </div>
                  ))}
                </div>
              ))}
              {d.occupancy.length === 0 && <div className="muted">{t('common:empty')}</div>}
            </Card>

            <Card title={t('needsDecision')} onClick={() => navigate('/decisions')}>
              <div className="num" style={{ fontSize: 48, color: d.pending.total ? colors.orange : colors.norm }}>{d.pending.total}</div>
              {d.pending.total === 0 && <div className="text-norm" style={{ marginTop: 8 }}>{t('nothingPending')}</div>}
              {Object.entries(d.pending.by_kind).map(([k, n]) => (
                <div key={k} className="row">
                  <span className="grow">{t(`kinds.${k}`, { defaultValue: k })}</span>
                  <b>{n}</b>
                </div>
              ))}
            </Card>

            <Card title={t('arrivals7d')} onClick={() => navigate('/timeline')}>
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('common:date')}</th>
                    <th>{t('arrivals')}</th>
                    <th>{t('departures')}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.arrivals_7d.map((r) => (
                    <tr key={r.date}>
                      <td>{shortDate(r.date)}</td>
                      <td>{r.arrivals}</td>
                      <td>{r.departures}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            <Card title={t('sportToday')} onClick={() => navigate('/sports')}>
              {d.sport_today.length === 0 && <div className="muted">{t('noSport')}</div>}
              {d.sport_today.map((s) => (
                <div key={s.session_id} style={{ marginBottom: 8 }}>
                  <div className="row">
                    <span className="grow">
                      {new Date(s.starts_at).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })} · {s.name}
                    </span>
                    <b>{s.booked}/{s.capacity}</b>
                  </div>
                  <Bar100 value={percent(s.booked, s.capacity)} />
                </div>
              ))}
            </Card>

            <Card className="span-2" title={t('recentAudit')} onClick={() => navigate('/audit')}>
              {d.recent_audit.slice(0, 6).map((a, i) => (
                <div key={i} className="row" style={{ fontSize: 14, padding: '7px 0', borderBottom: '1px solid var(--c-gray-200)', alignItems: 'baseline', gap: 12 }}>
                  <span className="muted" style={{ width: 92, flex: 'none' }}>{new Date(a.at).toLocaleString(i18n.language, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span style={{ fontWeight: 500 }}>{actionLabel(a.action)}</span>
                    <span className="muted"> · {objectLabel(a.object_type, a.object_id)}</span>
                  </span>
                  <span className="muted" style={{ whiteSpace: 'nowrap' }}>{a.actor_name ?? t('system')}</span>
                </div>
              ))}
              {d.recent_audit.length === 0 && <div className="muted">{t('emptyAudit')}</div>}
            </Card>
          </div>

          <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))' }}>
            <Card title={t('chartOccupancy30')} onClick={() => navigate('/timeline')}>
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={d.occupancy_30d.map((r) => ({ ...r, day: shortDate(r.date) }))}>
                  <CartesianGrid stroke={colors.bedFree} />
                  <XAxis dataKey="day" stroke={colors.gray} fontSize={11} />
                  <YAxis stroke={colors.gray} fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Area type="monotone" dataKey="total" name={t('beds')} stroke={colors.lightGray} fill={colors.bedFree} />
                  <Area type="monotone" dataKey="occupied" name={t('occupiedLabel')} stroke={colors.orange} fill={colors.yellow} fillOpacity={0.6} />
                </AreaChart>
              </ResponsiveContainer>
            </Card>

            <Card title={t('chartArrivals')} onClick={() => navigate('/timeline')}>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={d.arrivals_7d.map((r) => ({ ...r, day: shortDate(r.date) }))}>
                  <CartesianGrid stroke={colors.bedFree} />
                  <XAxis dataKey="day" stroke={colors.gray} fontSize={11} />
                  <YAxis stroke={colors.gray} fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="arrivals" name={t('arrivals')} fill={colors.yellow} />
                  <Bar dataKey="departures" name={t('departures')} fill={colors.darkGray} />
                </BarChart>
              </ResponsiveContainer>
            </Card>

            <Card title={t('chartSport')} onClick={() => navigate('/sports')}>
              <ResponsiveContainer width="100%" height={240}>
                {sportEmpty ? empty(t('emptySport'), t('emptySportHint')) : <BarChart data={d.sport_weekly.map((w) => ({ ...w, week: shortDate(w.week) }))}>
                  <CartesianGrid stroke={colors.bedFree} />
                  <XAxis dataKey="week" stroke={colors.gray} fontSize={11} />
                  <YAxis stroke={colors.gray} fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="attended" stackId="s" name={t('attended')} fill={colors.norm} />
                  <Bar dataKey="no_show" stackId="s" name={t('noShow')} fill={colors.alarm} />
                </BarChart>}
              </ResponsiveContainer>
            </Card>

            <Card title={t('chartNoShow')} onClick={() => navigate('/sports')}>
              {sportEmpty && empty(t('emptySport'), t('emptySportHint'))}
              {ns && !sportEmpty && (
                <div style={{ position: 'relative' }}>
                  <ResponsiveContainer width="100%" height={240}>
                    <PieChart>
                      <Pie data={[{ name: t('attended'), value: ns.attended }, { name: t('noShow'), value: ns.noShow }]} dataKey="value" innerRadius={60} outerRadius={90}>
                        <Cell fill={colors.norm} />
                        <Cell fill={colors.alarm} />
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                  <div style={{ position: 'absolute', top: 96, left: 0, right: 0, textAlign: 'center', fontSize: 28, fontFamily: 'var(--font-number)', fontWeight: 700, pointerEvents: 'none' }}>{ns.share}%</div>
                </div>
              )}
            </Card>

            <Card title={t('chartFunnel')} onClick={() => navigate('/imports')}>
              <ResponsiveContainer width="100%" height={240}>
                {funnelEmpty ? empty(t('emptyFunnel'), t('emptyFunnelHint')) : <BarChart layout="vertical" data={funnelRows(d.import_funnel, { uploaded: t('uploaded'), allocated: t('allocated'), pending: t('pendingLabel') })}>
                  <CartesianGrid stroke={colors.bedFree} />
                  <XAxis type="number" stroke={colors.gray} fontSize={11} />
                  <YAxis type="category" dataKey="name" stroke={colors.gray} fontSize={12} width={110} />
                  <Tooltip />
                  <Bar dataKey="value" fill={colors.orange} />
                </BarChart>}
              </ResponsiveContainer>
            </Card>
          </div>
        </div>
      )}
    </>
  )
}
