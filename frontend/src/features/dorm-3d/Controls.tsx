// View controls shared by every building maquette: one dock of buttons on the stage (zoom, turn, plan view,
// reset, full screen), keyboard shortcuts on the focused stage, a «how to move» card, and the hover chip.
import { useEffect, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { Room3D } from './model'
import type { SceneHandle } from './Scene'

type Scene = RefObject<SceneHandle | null>

const I = {
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  left: (
    <>
      <path d="M4 12a8 8 0 1 0 2.4-5.7" />
      <path d="M4 4v5h5" />
    </>
  ),
  right: (
    <>
      <path d="M20 12a8 8 0 1 1-2.4-5.7" />
      <path d="M20 4v5h-5" />
    </>
  ),
  top: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 12h16M12 4v8" />
    </>
  ),
  home: (
    <>
      <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  full: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  exitFull: <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />,
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7" />
      <path d="M12 17h.01" />
    </>
  ),
}

function Icon({ d }: { d: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {d}
    </svg>
  )
}

function DockBtn({ icon, label, onClick, pressed }: { icon: ReactNode; label: string; onClick: () => void; pressed?: boolean }) {
  return (
    <button type="button" className="d3-dock-btn" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>
      <Icon d={icon} />
    </button>
  )
}

/**
 * Buttons on the stage. `touch` is the shift worker's phone: big buttons in one row, no keyboard hints.
 * Lives inside `.d3-stage` (or `.wk3d-stage`): full screen takes that element.
 */
export function SceneDock({ scene, touch = false, help, floorPick = true }: { scene: Scene; touch?: boolean; help?: string; floorPick?: boolean }) {
  const { t } = useTranslation('dorm3d')
  const [top, setTop] = useState(false)
  const [open, setOpen] = useState(false)
  const [full, setFull] = useState(false)
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  const toggleTop = () => {
    scene.current?.top(!top)
    setTop(!top)
  }
  const reset = () => {
    setTop(false)
    scene.current?.reset()
  }
  const fullscreen = (el: Element | null) => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void el?.requestFullscreen?.()
  }

  if (touch) {
    return (
      <div className="d3-dock d3-dock-touch">
        <DockBtn icon={I.left} label={t('ctl.left')} onClick={() => scene.current?.rotate(-1)} />
        <DockBtn icon={I.right} label={t('ctl.right')} onClick={() => scene.current?.rotate(1)} />
        <span className="d3-dock-sep" />
        <DockBtn icon={I.minus} label={t('zoomOut')} onClick={() => scene.current?.zoom(-1)} />
        <DockBtn icon={I.plus} label={t('zoomIn')} onClick={() => scene.current?.zoom(1)} />
      </div>
    )
  }

  return (
    <>
      <div className="d3-dock" role="toolbar" aria-label={t('ctl.label')}>
        <DockBtn icon={I.plus} label={`${t('zoomIn')} (+)`} onClick={() => scene.current?.zoom(1)} />
        <DockBtn icon={I.minus} label={`${t('zoomOut')} (−)`} onClick={() => scene.current?.zoom(-1)} />
        <span className="d3-dock-sep" />
        <DockBtn icon={I.left} label={`${t('ctl.left')} (←)`} onClick={() => scene.current?.rotate(-1)} />
        <DockBtn icon={I.right} label={`${t('ctl.right')} (→)`} onClick={() => scene.current?.rotate(1)} />
        <DockBtn icon={I.top} label={`${t('ctl.top')} (T)`} pressed={top} onClick={toggleTop} />
        <span className="d3-dock-sep" />
        <DockBtn icon={I.home} label={`${t('resetView')} (0)`} onClick={reset} />
        <button
          type="button"
          className="d3-dock-btn"
          aria-label={full ? t('ctl.exitFull') : t('ctl.full')}
          title={full ? t('ctl.exitFull') : t('ctl.full')}
          onClick={(e) => fullscreen(e.currentTarget.closest('.d3-stage'))}
        >
          <Icon d={full ? I.exitFull : I.full} />
        </button>
        <DockBtn icon={I.help} label={t('ctl.help')} pressed={open} onClick={() => setOpen((v) => !v)} />
      </div>
      {open && (
        <div className="d3-help" role="dialog" aria-label={t('ctl.help')}>
          <div className="row" style={{ alignItems: 'center' }}>
            <span className="caps grow">{t('ctl.help')}</span>
            <button type="button" className="d3-help-x" aria-label={t('close')} onClick={() => setOpen(false)}>
              ×
            </button>
          </div>
          {help && <p className="d3-help-lead">{help}</p>}
          <dl>
            {(['turn', 'tilt', 'zoom', 'dbl', 'pan', 'floor', 'reset'] as const).filter((k) => floorPick || k !== 'floor').map((k) => (
              <div key={k}>
                <dt>{t(`ctl.how.${k}.what`)}</dt>
                <dd>{t(`ctl.how.${k}.how`)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </>
  )
}

/** Keyboard on the focused stage: ← → turn, + − zoom, T plan view, 0 reset, Esc closes the room. */
export function useSceneKeys(scene: Scene, onEscape?: () => void) {
  return (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return
    const s = scene.current
    if (!s) return
    const k = e.key
    if (k === 'ArrowLeft') s.rotate(-1)
    else if (k === 'ArrowRight') s.rotate(1)
    else if (k === '+' || k === '=') s.zoom(1)
    else if (k === '-' || k === '_') s.zoom(-1)
    else if (k === 't' || k === 'T' || k === 'е' || k === 'Е') s.top(true)
    else if (k === '0' || k === 'Home') s.reset()
    else if (k === 'Escape' && onEscape) onEscape()
    else return
    e.preventDefault()
  }
}

/** Chip in the stage corner: which room is under the pointer and how full it is. */
export function HoverChip({ room, except }: { room: Room3D | null; except?: number | null }) {
  const { t } = useTranslation('dorm3d')
  if (!room || room.room.id === except) return null
  return (
    <div className="d3-hover">
      <b>{room.room.code}</b>
      <span className="muted">
        {room.state === 'repair' ? t('state.repair') : t('hoverBeds', { busy: room.busy, total: room.capacity })}
      </span>
    </div>
  )
}
