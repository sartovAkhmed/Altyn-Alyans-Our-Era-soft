// "How housing works": the real sequence from an HR list to the worker's pass, each step links to its page.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

const STEPS = [
  { key: 'import', to: '/imports' },
  { key: 'propose', to: '/floor-map' },
  { key: 'decide', to: '/decisions' },
  { key: 'pass', to: '/floor-map' },
] as const

const STORAGE_KEY = 'aa.howItWorks.hidden'

function readHidden() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function writeHidden(v: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, v ? '1' : '0')
  } catch {
    /* private mode: the strip just shows again next time */
  }
}

export function useHowItWorks() {
  const [hidden, setHidden] = useState(readHidden)
  const set = (v: boolean) => {
    writeHidden(v)
    setHidden(v)
  }
  return { hidden, hide: () => set(true), show: () => set(false) }
}

export function HowItWorks({ onHide }: { onHide: () => void }) {
  const { t } = useTranslation('dashboard')
  return (
    <section className="how" aria-labelledby="how-title">
      <div className="how-head">
        <div>
          <div className="label-accent">{t('how.kicker')}</div>
          <h2 id="how-title" className="how-title">{t('how.title')}</h2>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onHide}>{t('how.hide')}</button>
      </div>
      <ol className="how-steps">
        {STEPS.map((s, i) => (
          <li key={s.key} className="how-step">
            <span className="how-n" aria-hidden>{i + 1}</span>
            <span className="how-step-title">{t(`how.${s.key}.title`)}</span>
            <span className="how-step-text">{t(`how.${s.key}.text`)}</span>
            <Link className="how-link" to={s.to}>{t(`how.${s.key}.link`)} →</Link>
          </li>
        ))}
      </ol>
    </section>
  )
}
