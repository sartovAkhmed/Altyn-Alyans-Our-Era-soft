// «Тренажёр коменданта»: the game screen. All logic is in ./engine (pure); here only state and drawing.
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Modal, PageHeader } from '@/brand/components'
import {
  BASE_POINTS, BUILDINGS, H6_PENALTY, HINT_COST, MOVE_COST, accuracy, bestFor, endDay, evict, findBed, hint, newGame, nextDay,
  occupancy, place, roomOfBed, stars, verdict,
  type Check, type Difficulty, type GameState, type LogEntry, type Person, type Room, type SoftCode, type Verdict,
} from './engine'
import './game.css'

const BEST_KEY = 'vakhta.game.best'
const DIFFS: Difficulty[] = ['easy', 'normal', 'hard']

function loadBest(): Partial<Record<Difficulty, number>> {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}')
  } catch {
    return {}
  }
}
const randomSeed = () => 1000 + Math.floor(Math.random() * 9000)
const signed = (n: number) => (n > 0 ? `+${n}` : String(n))

export default function GamePage() {
  const { t } = useTranslation('game')
  const [diff, setDiff] = useState<Difficulty>('normal')
  const [game, setGame] = useState<GameState | null>(null)
  const [best, setBest] = useState(loadBest)

  const start = (seed: number, d: Difficulty) => setGame(newGame(seed, d))

  if (!game) {
    return (
      <div className="gm-intro">
        <PageHeader title={t('title')} subtitle={t('subtitle')} />
        <div className="card gm-intro-card">
          <p className="gm-lead">{t('intro.lead')}</p>
          <ol className="gm-how">
            {(['how1', 'how2', 'how3', 'how4'] as const).map((k) => <li key={k}>{t(`intro.${k}`)}</li>)}
          </ol>
          <div className="gm-label">{t('intro.difficulty')}</div>
          <div className="gm-diffs" role="radiogroup" aria-label={t('intro.difficulty')}>
            {DIFFS.map((d) => (
              <button key={d} type="button" role="radio" aria-checked={diff === d} className={`gm-diff ${diff === d ? 'on' : ''}`} onClick={() => setDiff(d)}>
                <strong>{t(`diff.${d}`)}</strong>
                <span>{t(`diffHint.${d}`)}</span>
                {best[d] != null && <em>{t('intro.best', { score: best[d] })}</em>}
              </button>
            ))}
          </div>
          <Button size="lg" onClick={() => start(randomSeed(), diff)}>{t('intro.start')}</Button>
        </div>
      </div>
    )
  }

  return (
    <Board
      key={`${game.seed}-${game.difficulty}`}
      initial={game}
      best={best[game.difficulty]}
      onRecord={(score) => {
        const next = { ...best, [game.difficulty]: Math.max(score, best[game.difficulty] ?? -Infinity) }
        localStorage.setItem(BEST_KEY, JSON.stringify(next))
        setBest(next)
      }}
      onRestart={(same) => start(same ? game.seed : randomSeed(), game.difficulty)}
      onQuit={() => setGame(null)}
    />
  )
}

function Board({ initial, best, onRecord, onRestart, onQuit }: {
  initial: GameState
  best?: number
  onRecord: (score: number) => void
  onRestart: (same: boolean) => void
  onQuit: () => void
}) {
  const { t } = useTranslation('game')
  const [s, setS] = useState(initial)
  const [selected, setSelected] = useState<string | null>(initial.queue[0]?.id ?? null)
  const [target, setTarget] = useState<string | null>(null)
  const [gain, setGain] = useState<{ n: number; key: number } | null>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)

  const person = s.queue.find((p) => p.id === selected) ?? null
  // Verdict for every free bed of the selected person: the board lights up allowed / blocked beds.
  const verdicts = useMemo(() => {
    const m = new Map<string, Verdict>()
    if (!person) return m
    for (const r of s.rooms) for (const b of r.beds) if (!b.occupant) m.set(b.code, verdict(s, person, b.code))
    return m
  }, [s, person])
  const bestNow = useMemo(() => (person ? bestFor(s, person) : null), [s, person])
  const placeable = useMemo(() => s.queue.filter((p) => bestFor(s, p)).length, [s])
  const occ = occupancy(s)

  const update = (next: GameState, delta?: number) => {
    setS(next)
    if (delta) setGain({ n: delta, key: Date.now() })
  }
  const choosePerson = (id: string) => {
    setSelected(id)
    setTarget(null)
  }
  const doPlace = () => {
    if (!person || !target) return
    const before = s.score
    const { state, verdict: v } = place(s, person.id, target)
    if (!v.allowed) return
    update(state, state.score - before)
    setTarget(null)
    setSelected(state.queue[0]?.id ?? null)
  }
  const doEvict = (bed: string) => {
    const before = s.score
    const next = evict(s, bed)
    update(next, next.score - before)
    setSelected(next.queue[0]?.id ?? null)
    setTarget(null)
  }
  const doHint = () => {
    if (!person) return
    const next = hint(s, person.id)
    update(next, -HINT_COST)
    if (next.hint) setTarget(next.hint.bed)
  }
  const finishDay = () => {
    setConfirmEnd(false)
    const before = s.score
    const next = endDay(s)
    update(next, next.score - before || undefined)
    setTarget(null)
    if (next.phase === 'over' && (best == null || next.score > best)) onRecord(next.score)
  }
  const morning = () => {
    const next = nextDay(s)
    setS(next)
    setSelected(next.queue[0]?.id ?? null)
    setTarget(null)
  }

  const todayLog = s.log.filter((l) => l.day === s.day && l.kind !== 'day').slice().reverse()

  return (
    <div className="gm">
      <div className="gm-top">
        <div className="gm-title">
          <h1>{t('title')}</h1>
          <span className="gm-sub">{t(`diff.${s.difficulty}`)} · {t('seed', { seed: s.seed })}</span>
        </div>
        <div className="gm-stats">
          <Stat label={t('day', { day: s.day, days: s.days })} value={<DayDots day={s.day} days={s.days} />} />
          <Stat label={t('score')} value={
            <span className="gm-score">{s.score}{gain && <span key={gain.key} className={`gm-gain ${gain.n < 0 ? 'neg' : ''}`}>{signed(gain.n)}</span>}</span>
          } />
          <Stat label={t('accuracy')} value={`${accuracy(s.stats)}%`} />
          <Stat label={t('occupancy')} value={`${occ.busy}/${occ.total}`} />
          <Stat label={t('queueCount')} value={s.queue.length} />
        </div>
        <div className="gm-actions">
          <Button variant="ghost" onClick={onQuit}>{t('newGame')}</Button>
          <Button onClick={() => (placeable ? setConfirmEnd(true) : finishDay())} disabled={s.phase !== 'play'}>{t('endDay')}</Button>
        </div>
      </div>

      <div className="gm-body">
        <aside className="gm-queue card">
          <div className="gm-qhead">
            <h2>{t('queue')} <span className="gm-count">{s.queue.length}</span></h2>
            {person && bestNow && s.phase === 'play' && (
              <button type="button" className="gm-hintbtn" onClick={doHint} title={t('panel.hint', { cost: HINT_COST })}>{t('panel.hint', { cost: HINT_COST })}</button>
            )}
          </div>
          {s.queue.length === 0 && <p className="gm-muted">{t('queueEmpty')}</p>}
          <div className="gm-people">
            {s.queue.map((p) => (
              <PersonCard key={p.id} p={p} active={p.id === selected} onClick={() => choosePerson(p.id)} />
            ))}
          </div>
        </aside>

        <section className="gm-camp" aria-label={t('title')}>
          {todayLog.length > 0 && (
            <div className="gm-events" aria-live="polite">
              <strong>{t('log.title')}</strong>
              <ul>{todayLog.map((l, i) => <LogLine key={i} l={l} />)}</ul>
            </div>
          )}
          <Legend />
          <div className="gm-buildings">
            {BUILDINGS.map((b) => (
              <div key={b.code} className="gm-building">
                <div className="gm-bhead"><strong>{b.code}</strong><span>{t(`building.${b.code}`)}</span></div>
                {[...b.floors.keys()].reverse().map((fi) => (
                  <div key={fi} className="gm-floor">
                    <div className="gm-flabel">{t('floor', { n: fi + 1 })}{b.floors[fi].female ? ` · ${t('female')}` : ''}</div>
                    <div className="gm-rooms">
                      {s.rooms.filter((r) => r.building === b.code && r.floor === fi + 1).map((r) => (
                        <RoomBox key={r.code} room={r} day={s.day} verdicts={verdicts} hintBed={s.hint?.personId === selected ? s.hint.bed : null}
                          target={target} hasPerson={!!person} onBed={(code) => setTarget(code === target ? null : code)} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>

        <aside className={`gm-side ${target ? 'has-target' : ''}`}>
          <div className="card gm-panel">
            {target && (
              <button type="button" className="gm-close" onClick={() => setTarget(null)} aria-label={t('panel.cancel')} title={t('panel.cancel')}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            )}
            <Panel s={s} person={person} target={target} bestNow={bestNow} onPlace={doPlace} onEvict={doEvict} onCancel={() => setTarget(null)} />
          </div>
        </aside>
      </div>

      <Modal open={confirmEnd} onClose={() => setConfirmEnd(false)} title={t('confirmEnd.title')}
        footer={<><Button variant="ghost" onClick={() => setConfirmEnd(false)}>{t('confirmEnd.back')}</Button><Button variant="danger" onClick={finishDay}>{t('confirmEnd.ok')}</Button></>}>
        <p>{t('confirmEnd.text', { n: placeable, penalty: placeable * H6_PENALTY })}</p>
      </Modal>

      <Modal open={s.phase === 'dayEnd'} onClose={morning} title={t('report.title', { day: s.day })}
        footer={<Button onClick={morning}>{t('report.next')}</Button>}>
        <Report s={s} />
      </Modal>

      <Modal open={s.phase === 'over'} onClose={onQuit} title={t('over.title')}
        footer={<><Button variant="ghost" onClick={() => onRestart(true)}>{t('over.again')}</Button><Button onClick={() => onRestart(false)}>{t('over.another')}</Button></>}>
        <Over s={s} best={best} />
      </Modal>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return <div className="gm-stat"><span>{label}</span><strong>{value}</strong></div>
}
function DayDots({ day, days }: { day: number; days: number }) {
  return <span className="gm-dots">{Array.from({ length: days }, (_, i) => <i key={i} className={i + 1 < day ? 'done' : i + 1 === day ? 'now' : ''} />)}</span>
}

function PersonCard({ p, active, onClick }: { p: Person; active: boolean; onClick: () => void }) {
  const { t } = useTranslation('game')
  return (
    <button type="button" className={`gm-person ${active ? 'on' : ''}`} onClick={onClick} aria-pressed={active}>
      <span className={`gm-avatar ${p.shift}`} aria-hidden>{p.gender === 'f' ? '♀' : '♂'}</span>
      <span className="gm-pmain">
        <span className="gm-pname">{p.name}</span>
        <span className="gm-ptags">
          <span>{t(`dept.${p.dept}`)}</span>
          {p.itr && <span className="gm-tag-itr">{t('itr')}</span>}
          <span>{t(`shift.${p.shift}`)}</span>
          <span>{t('group', { g: p.group })}</span>
          <span>{t('until', { day: p.until })}</span>
        </span>
        <span className="gm-preason">
          {p.reason && <span className={`gm-reason r-${p.reason}`}>{t(`reason.${p.reason}`)}</span>}
          {p.ownBed && <span className="gm-own">{t('ownBed', { bed: p.ownBed })}</span>}
        </span>
      </span>
    </button>
  )
}

function Legend() {
  const { t } = useTranslation('game')
  return (
    <div className="gm-legend">
      <span><i className="gm-bed occ day" />{t('legend.day')}</span>
      <span><i className="gm-bed occ night" />{t('legend.night')}</span>
      <span><i className="gm-bed" />{t('legend.free')}</span>
      <span><i className="gm-bed reserved" />{t('legend.reserved')}</span>
      <span><i className="gm-bed repair" />{t('legend.repair')}</span>
    </div>
  )
}

function RoomBox({ room, day, verdicts, hintBed, target, hasPerson, onBed }: {
  room: Room; day: number; verdicts: Map<string, Verdict>; hintBed: string | null; target: string | null; hasPerson: boolean
  onBed: (code: string) => void
}) {
  const { t } = useTranslation('game')
  const repair = room.repairUntil > day
  return (
    <div className={`gm-room ${repair ? 'repair' : ''}`} title={repair ? t('repairUntil', { day: room.repairUntil }) : undefined}>
      <div className="gm-rcode">{room.code.split('-')[1]}</div>
      <div className="gm-beds">
        {room.beds.map((b) => {
          const v = verdicts.get(b.code)
          const cls = ['gm-bed']
          let label = ''
          if (b.occupant) cls.push('occ', b.occupant.shift)
          else if (repair) cls.push('repair')
          else {
            if (b.reserved) cls.push('reserved')
            if (hasPerson && v) {
              cls.push(v.allowed ? 'ok' : 'no')
              if (v.allowed) label = signed(v.points)
            }
          }
          if (b.code === hintBed) cls.push('hint')
          if (b.code === target) cls.push('target')
          const who = b.occupant ? `${b.occupant.name} · ${t(`dept.${b.occupant.dept}`)} · ${t(`shift.${b.occupant.shift}`)} · ${t('group', { g: b.occupant.group })}` : b.code
          return (
            <button key={b.code} type="button" className={cls.join(' ')} onClick={() => onBed(b.code)} title={who} aria-label={who}>
              {b.occupant ? (b.occupant.gender === 'f' ? '♀' : b.occupant.group) : label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function CheckLine({ c, gender }: { c: Check; gender: string }) {
  const { t } = useTranslation('game')
  const key = c.code === 'H4' ? `${c.ok ? 'ok' : 'fail'}_${gender}` : c.code === 'H7' && !c.ok && c.params?.day ? 'fail_reserved' : c.ok ? 'ok' : 'fail'
  return (
    <li className={`gm-check ${c.ok ? 'ok' : 'fail'}`}>
      <span className="gm-mark" aria-hidden>{c.ok ? '✓' : '✕'}</span>
      <span className="grow">
        <span className="gm-cname">{t(`rule.${c.code}.name`)}</span>
        <span className="gm-ctext">{t(`rule.${c.code}.${key}`, c.params ?? {})}</span>
      </span>
      {c.points != null && <span className={`gm-pts ${c.points < 0 ? 'neg' : c.points > 0 ? 'pos' : ''}`}>{signed(c.points)}</span>}
    </li>
  )
}

function Panel({ s, person, target, bestNow, onPlace, onEvict, onCancel }: {
  s: GameState; person: Person | null; target: string | null; bestNow: { bed: string; points: number } | null
  onPlace: () => void; onEvict: (bed: string) => void; onCancel: () => void
}) {
  const { t } = useTranslation('game')
  const bed = target ? findBed(s, target) : null

  // A resident's bed: show who lives there and offer to move them.
  if (bed?.occupant) {
    const p = bed.occupant
    return (
      <>
        <h3>{t('panel.resident', { bed: bed.code })}</h3>
        <PersonCard p={p} active={false} onClick={() => undefined} />
        <p className="gm-muted">{t('panel.earned', { points: signed(p.earned ?? 0) })}</p>
        <Button variant="secondary" disabled={s.phase !== 'play'} onClick={() => onEvict(bed.code)}>{t('panel.move', { cost: MOVE_COST })}</Button>
        <p className="gm-muted small">{t('panel.moveHint')}</p>
      </>
    )
  }
  if (!person) {
    return (
      <>
        {bed && <h3>{bed.reserved ? t('panel.reserved', { name: bed.reserved.person.name, day: bed.reserved.from }) : t('panel.emptyBed', { bed: bed.code })}</h3>}
        <p className="gm-muted">{t('panel.help')}</p>
      </>
    )
  }
  if (!bed) {
    return (
      <>
        <PersonCard p={person} active onClick={() => undefined} />
        <p className="gm-muted">{bestNow ? t('panel.pickBed') : t('panel.noBed')}</p>
        {s.hint?.personId === person.id && <p className="gm-hint">{t('panel.hintShown', { bed: s.hint.bed })}</p>}
      </>
    )
  }

  const v = verdict(s, person, bed.code)
  const hard = v.checks.filter((c) => c.code.startsWith('H'))
  const soft = v.checks.filter((c) => c.code.startsWith('S'))
  const room = roomOfBed(s, bed.code)!
  return (
    <>
      <h3>{t('panel.check', { bed: bed.code })}</h3>
      <div className="gm-who">{person.name}{room.repairUntil > s.day ? ` · ${t('repairUntil', { day: room.repairUntil })}` : ''}</div>
      <div className="gm-label">{t('panel.hard')}</div>
      <ul className="gm-checks">
        {hard.every((c) => c.ok) ? (
          <li className="gm-check ok">
            <span className="gm-mark" aria-hidden>✓</span>
            <span className="grow"><span className="gm-cname">{hard.map((c) => c.code).join(' · ')}</span><span className="gm-ctext">{t('panel.hardOk')}</span></span>
          </li>
        ) : (
          hard.filter((c) => !c.ok).map((c) => <CheckLine key={c.code} c={c} gender={person.gender} />)
        )}
      </ul>
      <div className="gm-label">{t('panel.soft')}</div>
      <ul className="gm-checks">{soft.map((c) => <CheckLine key={c.code} c={c} gender={person.gender} />)}</ul>
      <div className="gm-total">
        <span>{t('panel.total')}</span>
        <strong>{signed(v.points)}</strong>
      </div>
      {v.allowed && bestNow && (
        <p className={v.points >= bestNow.points ? 'gm-good' : 'gm-warn'}>
          {v.points >= bestNow.points ? t('panel.bestHere') : t('panel.betterExists', { points: signed(bestNow.points) })}
        </p>
      )}
      {!v.allowed && <p className="gm-bad">{t('panel.blocked')}</p>}
      <div className="gm-row">
        <Button variant="ghost" onClick={onCancel}>{t('panel.cancel')}</Button>
        <Button className="grow" disabled={!v.allowed || s.phase !== 'play'} onClick={onPlace}>{v.allowed ? t('panel.place', { points: signed(v.points + (person.housed ? 0 : BASE_POINTS)) }) : t('panel.placeBlocked')}</Button>
      </div>
    </>
  )
}

function LogLine({ l }: { l: LogEntry }) {
  const { t } = useTranslation('game')
  const tone = l.kind === 'h6' || l.kind === 'repair' || l.kind === 'shift' ? 'bad' : l.kind === 'deferred' || l.kind === 'repairDone' ? 'good' : ''
  return <li className={tone}>{t(`log.${l.kind}`, l.params ?? {})}</li>
}

function Misses({ misses }: { misses: Partial<Record<SoftCode, number>> }) {
  const { t } = useTranslation('game')
  const rows = (Object.entries(misses) as [SoftCode, number][]).sort((a, b) => b[1] - a[1])
  if (!rows.length) return <p className="gm-good">{t('report.noMisses')}</p>
  return <ul className="gm-misses">{rows.map(([code, n]) => <li key={code}><span>{t(`rule.${code}.name`)}</span><strong>×{n}</strong></li>)}</ul>
}

function Report({ s }: { s: GameState }) {
  const { t } = useTranslation('game')
  const d = s.today
  return (
    <div className="gm-report">
      <div className="gm-kpis">
        <Stat label={t('report.placed')} value={d.placed} />
        <Stat label={t('report.perfect')} value={d.perfect} />
        <Stat label={t('report.accuracy')} value={`${accuracy(d)}%`} />
        <Stat label={t('report.h6')} value={d.h6} />
        <Stat label={t('report.delta')} value={signed(s.score - d.scoreStart)} />
      </div>
      <div className="gm-label">{t('report.misses')}</div>
      <Misses misses={d.misses} />
      <ul className="gm-loglist">{s.log.filter((l) => l.day === s.day && (l.kind === 'h6' || l.kind === 'deferred')).map((l, i) => <LogLine key={i} l={l} />)}</ul>
    </div>
  )
}

function Over({ s, best }: { s: GameState; best?: number }) {
  const { t } = useTranslation('game')
  const n = stars(s)
  return (
    <div className="gm-report">
      <div className="gm-stars" aria-label={`${n}/3`}>{[1, 2, 3].map((i) => <span key={i} className={i <= n ? 'on' : ''}>★</span>)}</div>
      <p className="gm-verdict">{t(`over.stars${n}`)}</p>
      <div className="gm-kpis">
        <Stat label={t('over.total')} value={s.score} />
        <Stat label={t('report.accuracy')} value={`${accuracy(s.stats)}%`} />
        <Stat label={t('report.placed')} value={s.stats.placed} />
        <Stat label={t('report.h6')} value={s.stats.h6} />
        <Stat label={t('over.hints')} value={s.stats.hints} />
        <Stat label={t('over.moves')} value={s.stats.moves} />
      </div>
      {(best == null || s.score >= best) && <p className="gm-good">{t('over.record')}</p>}
      <div className="gm-label">{t('report.misses')}</div>
      <Misses misses={s.stats.misses} />
    </div>
  )
}
