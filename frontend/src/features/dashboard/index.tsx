import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, ErrorBox, Loading, PageHeader, Select } from '@/brand/components'
import { colors } from '@/brand/tokens'
import { useAuth } from '@/app/auth'
import { actionLabel, objectName } from '@/features/audit/codes'
import { useCamps } from '@/features/structure/api'
import { useDashboard } from './api'
import { funnelRows, groupByCamp, noShowShare, shortDate } from './helpers'
import { HowItWorks, useHowItWorks } from './HowItWorks'
import { BuildingSheet, type BuildingRef } from './BuildingSheet'

export default function DashboardPage() {
  const { t, i18n } = useTranslation('dashboard')
  const navigate = useNavigate()
  const [camp, setCamp] = useState<number | undefined>()
  const [preview, setPreview] = useState<BuildingRef | null>(null)
  const camps = useCamps()
  const q = useDashboard(camp)
  const d = q.data

  const { me } = useAuth()
  const how = useHowItWorks()
  const housing = me?.role === 'superadmin' || me?.role === 'commandant'
  const sport = me?.role === 'superadmin' || me?.role === 'sport_admin'
  // A card is a link only if the role may open the page behind it (HR has no housing pages).
  const go = (path: string, allowed: boolean) => (allowed ? () => navigate(path) : undefined)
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

  const campsRows = d ? groupByCamp(d.occupancy) : []
  const totalBeds = campsRows.reduce((n, c) => n + c.beds, 0)
  const totalTaken = campsRows.reduce((n, c) => n + c.occupied, 0)
  const today = new Date().toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <div className="row">
          {housing && how.hidden && <button type="button" className="btn btn-secondary btn-sm" onClick={how.show}>{t('how.show')}</button>}
          {multiCamp && <Select className="select" style={{ width: 'auto' }} value={camp ?? ''} onChange={(e) => setCamp(e.target.value ? Number(e.target.value) : undefined)} aria-label={t('common:camp')}>
            <option value="">{t('allCamps')}</option>
            {camps.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>}
          </div>
        }
      />
      <ErrorBox error={q.error} />
      <BuildingSheet value={preview} onClose={() => setPreview(null)} />
      {q.isLoading && <Loading />}
      {d && (
        <div className="col" style={{ gap: 16 }}>
          {/* Signature: every bed of the camp is one cell, lit when someone sleeps in it. */}
          <section className="night" aria-label={t('occupancy')}>
            <div className="night-top">
              <div>
                <div className="night-date">{today}</div>
                <div className="night-total">
                  <span className="night-big">{totalTaken}</span>
                  <span className="night-of">{t('bedsTaken', { n: totalBeds })}</span>
                </div>
              </div>
              <div className="night-side">
                <div className="night-stat">
                  <span className="night-stat-v">{totalBeds - totalTaken}</span>
                  <span className="night-stat-k">{t('freeNow')}</span>
                </div>
                <button type="button" className={`night-stat night-stat-link ${d.pending.total ? 'hot' : ''}`} onClick={go('/decisions', housing)} disabled={!housing}>
                  <span className="night-stat-v">{d.pending.total}</span>
                  <span className="night-stat-k">{t('toDecide')}{housing && ' →'}</span>
                </button>
              </div>
            </div>
            <div className="night-camps">
              {campsRows.map((c) => (
                <div key={c.camp} className="night-camp">
                  <div className="night-camp-head">
                    <span>{c.camp}</span>
                    <span className="night-camp-pct">{c.percent}%</span>
                  </div>
                  {c.buildings.map((b) => (
                    <button type="button" key={b.building} className="night-row" disabled={!housing} onClick={() => setPreview({ campId: b.camp_id, code: b.building, occupied: b.occupied, beds: b.beds, free: b.free })} title={housing ? t('building3d.open', { code: b.building }) : undefined}>
                      <span className="night-row-name">{b.building}</span>
                      <span className="night-cells" aria-hidden>
                        {Array.from({ length: b.beds }, (_, k) => <i key={k} className={k < b.occupied ? 'on' : ''} />)}
                      </span>
                      <span className={`night-row-free ${b.free <= 5 ? 'low' : ''}`}>{t('freeN', { n: b.free })}</span>
                    </button>
                  ))}
                </div>
              ))}
              {d.occupancy.length === 0 && <div className="night-row-free">{t('common:empty')}</div>}
            </div>
            <div className="night-legend">
              <span aria-hidden><i className="on" />{t('legendTaken')}</span>
              <span aria-hidden><i />{t('legendFree')}</span>
              {housing && <span className="night-legend-tip">{t('building3d.tip')}</span>}
            </div>
          </section>

          {housing && !how.hidden && <HowItWorks onHide={how.hide} />}

          <div className="dash-grid">
            <Card title={t('needsDecision')} onClick={go('/decisions', housing)}>
              {d.pending.total === 0 && <div className="text-norm">{t('nothingPending')}</div>}
              <div className="kv">
                {Object.entries(d.pending.by_kind).map(([k, n]) => (
                  <div key={k} className="kv-row">
                    <span>{t(`kinds.${k}`, { defaultValue: k })}</span>
                    <b>{n}</b>
                  </div>
                ))}
              </div>
            </Card>

            <Card title={t('arrivals7d')} onClick={go('/timeline', housing)}>
              <div className="kv">
                <div className="kv-row kv-head">
                  <span />
                  <span className="flow">
                    <span>{t('arrivals')}</span>
                    <span>{t('departures')}</span>
                  </span>
                </div>
                {d.arrivals_7d.map((r) => (
                  <div key={r.date} className="kv-row">
                    <span className="muted">{shortDate(r.date)}</span>
                    <span className="flow">
                      <span className={r.arrivals ? '' : 'zero'}>{r.arrivals ? `+${r.arrivals}` : '–'}</span>
                      <span className={r.departures ? '' : 'zero'}>{r.departures ? `−${r.departures}` : '–'}</span>
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            <Card title={t('sportToday')} onClick={go('/sports', sport)}>
              {d.sport_today.length === 0 && <div className="muted">{t('noSport')}</div>}
              <div className="kv">
                {d.sport_today.slice(0, 7).map((s) => (
                  <div key={s.session_id} className="kv-row">
                    <span className="muted" style={{ width: 44, flex: 'none' }}>{new Date(s.starts_at).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}</span>
                    <span className="grow ellipsis">{s.name}</span>
                    <b>{s.booked}/{s.capacity}</b>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="span-all" title={t('recentAudit')} onClick={go('/audit', housing)}>
              {d.recent_audit.slice(0, 6).map((a, i) => (
                <div key={i} className="row" style={{ fontSize: 14, padding: '7px 0', borderBottom: '1px solid var(--c-gray-200)', alignItems: 'baseline', gap: 12 }}>
                  <span className="muted" style={{ width: 92, flex: 'none' }}>{new Date(a.at).toLocaleString(i18n.language, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span style={{ fontWeight: 500 }}>{actionLabel(a.action)}</span>
                    <span className="muted"> · {objectName(a)}</span>
                  </span>
                  <span className="muted" style={{ whiteSpace: 'nowrap' }}>{a.actor_name ?? t('system')}</span>
                </div>
              ))}
              {d.recent_audit.length === 0 && <div className="muted">{t('emptyAudit')}</div>}
            </Card>
          </div>

          <div className="dash-charts">
            <Card title={t('chartOccupancy30')} onClick={go('/timeline', housing)}>
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={d.occupancy_30d.map((r) => ({ ...r, day: shortDate(r.date) }))}>
                  <CartesianGrid stroke={colors.gray200} vertical={false} />
                  <XAxis dataKey="day" stroke={colors.gray} fontSize={11} axisLine={false} tickLine={false} />
                  <YAxis stroke={colors.gray} fontSize={11} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: colors.gray100 }} contentStyle={{ borderRadius: 12, border: `1px solid ${colors.gray200}`, boxShadow: 'none', fontSize: 13 }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 13, paddingTop: 8 }} />
                  <Area type="monotone" dataKey="total" name={t('beds')} stroke={colors.lightGray} fill={colors.bedFree} />
                  <Area type="monotone" dataKey="occupied" name={t('occupiedLabel')} stroke={colors.accent} strokeWidth={2} fill={colors.primary} fillOpacity={0.35} />
                </AreaChart>
              </ResponsiveContainer>
            </Card>

            <Card title={t('chartArrivals')} onClick={go('/timeline', housing)}>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={d.arrivals_7d.map((r) => ({ ...r, day: shortDate(r.date) }))}>
                  <CartesianGrid stroke={colors.gray200} vertical={false} />
                  <XAxis dataKey="day" stroke={colors.gray} fontSize={11} axisLine={false} tickLine={false} />
                  <YAxis stroke={colors.gray} fontSize={11} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: colors.gray100 }} contentStyle={{ borderRadius: 12, border: `1px solid ${colors.gray200}`, boxShadow: 'none', fontSize: 13 }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 13, paddingTop: 8 }} />
                  <Bar dataKey="arrivals" name={t('arrivals')} fill={colors.primary} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="departures" name={t('departures')} fill={colors.darkGray} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Card>

            <Card title={t('chartSport')} onClick={go('/sports', sport)}>
              {sportEmpty ? empty(t('emptySport'), t('emptySportHint')) : <ResponsiveContainer width="100%" height={240}>
                <BarChart data={d.sport_weekly.map((w) => ({ ...w, week: shortDate(w.week) }))}>
                  <CartesianGrid stroke={colors.gray200} vertical={false} />
                  <XAxis dataKey="week" stroke={colors.gray} fontSize={11} axisLine={false} tickLine={false} />
                  <YAxis stroke={colors.gray} fontSize={11} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: colors.gray100 }} contentStyle={{ borderRadius: 12, border: `1px solid ${colors.gray200}`, boxShadow: 'none', fontSize: 13 }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 13, paddingTop: 8 }} />
                  <Bar dataKey="attended" stackId="s" name={t('attended')} fill={colors.norm} />
                  <Bar dataKey="no_show" stackId="s" name={t('noShow')} fill={colors.alarm} />
                </BarChart>
              </ResponsiveContainer>}
            </Card>

            {!sportEmpty && (
            <Card title={t('chartNoShow')} onClick={go('/sports', sport)}>
              {ns && !sportEmpty && (
                <div style={{ position: 'relative' }}>
                  <ResponsiveContainer width="100%" height={240}>
                    <PieChart>
                      <Pie data={[{ name: t('attended'), value: ns.attended }, { name: t('noShow'), value: ns.noShow }]} dataKey="value" innerRadius={60} outerRadius={90}>
                        <Cell fill={colors.norm} />
                        <Cell fill={colors.alarm} />
                      </Pie>
                      <Tooltip cursor={{ fill: colors.gray100 }} contentStyle={{ borderRadius: 12, border: `1px solid ${colors.gray200}`, boxShadow: 'none', fontSize: 13 }} />
                      <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 13, paddingTop: 8 }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div style={{ position: 'absolute', top: 96, left: 0, right: 0, textAlign: 'center', fontSize: 28, fontFamily: 'var(--font-number)', fontWeight: 700, pointerEvents: 'none' }}>{ns.share}%</div>
                </div>
              )}
            </Card>
            )}

            <Card title={t('chartFunnel')} onClick={go('/imports', true)}>
              {funnelEmpty ? empty(t('emptyFunnel'), t('emptyFunnelHint')) : <ResponsiveContainer width="100%" height={240}>
                <BarChart layout="vertical" data={funnelRows(d.import_funnel, { uploaded: t('uploaded'), allocated: t('allocated'), pending: t('pendingLabel') })}>
                  <CartesianGrid stroke={colors.gray200} vertical={false} />
                  <XAxis type="number" stroke={colors.gray} fontSize={11} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" stroke={colors.gray} fontSize={12} axisLine={false} tickLine={false} width={110} />
                  <Tooltip cursor={{ fill: colors.gray100 }} contentStyle={{ borderRadius: 12, border: `1px solid ${colors.gray200}`, boxShadow: 'none', fontSize: 13 }} />
                  <Bar dataKey="value" fill={colors.accent} radius={[0, 4, 4, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>}
            </Card>
          </div>
        </div>
      )}
    </>
  )
}
