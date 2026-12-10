// Frame around every sports 3D scene (team arena, hall with rows, gym): the canvas, big view buttons for a
// phone (turn, zoom, back to the start), the colour legend and a one-line hint under the scene.
import type { ReactNode, RefObject } from 'react'
import { useTranslation } from 'react-i18next'

export type ViewHandle = { rotate: (dir: 1 | -1) => void; zoom: (dir: 1 | -1) => void; reset: () => void }

const icon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
)

/** `overlay`: controls drawn over the scene (the layout editor's toolbar); `top`: a header line above the scene. */
export function ArenaFrame({ canvasRef, view, label, hint, overlay, top, tall }: { canvasRef: RefObject<HTMLCanvasElement | null>; view: RefObject<ViewHandle | null>; label: string; hint: string; overlay?: ReactNode; top?: ReactNode; tall?: boolean }) {
  const { t } = useTranslation(['worker', 'dorm3d'])
  const btn = (key: string, d: ReactNode, on: () => void) => (
    <button type="button" className="d3-dock-btn" aria-label={t(key)} title={t(key)} onClick={on}>
      {icon(d)}
    </button>
  )
  return (
    <div className="arena3d-wrap">
      {top}
      <div className={tall ? 'arena3d arena3d-tall' : 'arena3d'}>
        <canvas ref={canvasRef} aria-label={label} style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }} />
        <div className="d3-dock d3-dock-touch">
          {btn('dorm3d:ctl.left', <><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v5h5" /></>, () => view.current?.rotate(-1))}
          {btn('dorm3d:ctl.right', <><path d="M20 12a8 8 0 1 1-2.4-5.7" /><path d="M20 4v5h-5" /></>, () => view.current?.rotate(1))}
          <span className="d3-dock-sep" />
          {btn('dorm3d:zoomOut', <path d="M5 12h14" />, () => view.current?.zoom(-1))}
          {btn('dorm3d:zoomIn', <path d="M12 5v14M5 12h14" />, () => view.current?.zoom(1))}
          {btn('dorm3d:resetView', <><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /><circle cx="12" cy="12" r="2.5" /></>, () => view.current?.reset())}
        </div>
        {overlay}
      </div>
      <div className="arena3d-legend">
        {(['free', 'picked', 'mine', 'taken'] as const).map((k) => (
          <span key={k} className="arena3d-legend-item">
            <span className={`arena3d-chip ${k}`} />
            {t(`picker.legend.${k}`)}
          </span>
        ))}
      </div>
      <div className="arena3d-hint">{hint}</div>
    </div>
  )
}
