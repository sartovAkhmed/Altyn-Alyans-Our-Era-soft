// Top line of «Общежитие»: where you are (camp / building / floor), on which date, and which view.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ViewSwitch } from './ViewSwitch'

export function DormBar({ where, date, onDate }: { where: ReactNode; date: string; onDate: (d: string) => void }) {
  const { t } = useTranslation('common')
  return (
    <header className="dorm-bar">
      <div className="dorm-bar-where">
        <h1 className="dorm-bar-title">{t('nav.housing')}</h1>
        <div className="dorm-bar-line">
          {where}
          <label className="addr-date">
            <span>{t('housing:select.on')}</span>
            <input type="date" value={date} onChange={(e) => e.target.value && onDate(e.target.value)} aria-label={t('date')} />
          </label>
        </div>
      </div>
      <ViewSwitch />
    </header>
  )
}
