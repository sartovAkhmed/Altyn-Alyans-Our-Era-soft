// Ctrl+K global search (SPEC 7, Q47): people, rooms, bookings.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Badge, ErrorBox, Spinner } from '@/brand/components'
import { Bed3DButton, ShiftMark } from '@/features/housing-shared'
import { useSearch } from './api'
import { flattenResults, hitUrl, moveIndex, type Hit } from './results'
import './search.css'

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return v
}

const GROUP_ORDER: Hit['kind'][] = ['person', 'room', 'booking']

export default function CommandPalette({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('search')
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const q = useDebounced(text.trim(), 250)
  const search = useSearch(q)
  const hits = useMemo(() => (q.length >= 2 ? flattenResults(search.data) : []), [search.data, q])
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const [prevHits, setPrevHits] = useState(hits)
  if (prevHits !== hits) {
    setPrevHits(hits)
    setIndex(0)
  }

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [index])

  const go = (h: Hit | undefined) => {
    if (!h) return
    navigate(hitUrl(h))
    onClose()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setIndex((i) => moveIndex(i, 1, hits.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIndex((i) => moveIndex(i, -1, hits.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      go(hits[index])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  const renderHit = (h: Hit, i: number) => {
    const active = i === index
    let body
    if (h.kind === 'person') {
      const p = h.item
      body = (
        <>
          <span className="sp-main">{p.full_name}</span>
          <span className="sp-meta">
            {p.tab_number && <span>{p.tab_number}</span>}
            {p.type === 'guest' && <Badge tone="orange">{t('housing:person.guest')}</Badge>}
            {p.department && <span>{p.department}</span>}
            <ShiftMark shift={p.shift} />
            <span className="hs-code-badge">{p.bed_code || t('housing:person.noBed')}</span>
            {p.bed_code && <Bed3DButton code={p.bed_code} />}
          </span>
        </>
      )
    } else if (h.kind === 'room') {
      body = (
        <>
          <span className="sp-main">{h.item.code}</span>
          <span className="sp-meta">{t('openRoom')} <Bed3DButton roomId={h.item.id} /></span>
        </>
      )
    } else {
      body = (
        <>
          <span className="sp-main">{h.item.full_name}</span>
          <span className="sp-meta">
            {h.item.external_id && <span>{h.item.external_id}</span>}
            <span>{t('openBooking')}</span>
          </span>
        </>
      )
    }
    return (
      <div
        key={h.key}
        id={`sp-${h.key}`}
        data-index={i}
        role="option"
        aria-selected={active}
        className={`sp-hit ${active ? 'active' : ''}`}
        onMouseEnter={() => setIndex(i)}
        onMouseDown={(e) => {
          e.preventDefault()
          go(h)
        }}
      >
        {body}
      </div>
    )
  }

  let i = -1
  return (
    <div className="modal-backdrop sp-backdrop" onMouseDown={onClose}>
      <div className="sp-panel" role="dialog" aria-modal="true" aria-label={t('title')} onMouseDown={(e) => e.stopPropagation()}>
        <div className="sp-input-row">
          <input
            autoFocus
            className="sp-input"
            placeholder={t('placeholder')}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls="sp-list"
            aria-activedescendant={hits[index] ? `sp-${hits[index].key}` : undefined}
          />
          {search.isFetching && <Spinner />}
          <span className="caps">Esc</span>
        </div>
        <div className="sp-list" id="sp-list" role="listbox" ref={listRef}>
          {q.length < 2 && <div className="sp-empty">{t('hint')}</div>}
          {q.length >= 2 && search.isSuccess && !hits.length && <div className="sp-empty">{t('nothing')}</div>}
          {search.error && <ErrorBox error={search.error} />}
          {GROUP_ORDER.map((kind) => {
            const group = hits.filter((h) => h.kind === kind)
            if (!group.length) return null
            return (
              <div key={kind}>
                <div className="caps sp-group">{t(`groups.${kind}`)}</div>
                {group.map((h) => renderHit(h, ++i))}
              </div>
            )
          })}
        </div>
        <div className="sp-footer muted">{t('footer')}</div>
      </div>
    </div>
  )
}
