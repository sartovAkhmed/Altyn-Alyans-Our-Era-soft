// Compact top line of «Настройки лагеря», like «Общежитие»: where you are (camp / building) as the title,
// one line of numbers and actions under it, the section tabs on the right.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { SettingsTabs } from './SettingsTabs'
import type { Camp } from './api'

export function SettingsBar({ where, meta }: { where?: ReactNode; meta?: ReactNode }) {
  const { t } = useTranslation('structure')
  return (
    <header className="dorm-bar set-bar">
      <div className="dorm-bar-where">
        <h1 className="dorm-bar-title">{t('title')}</h1>
        {where && <div className="dorm-bar-line">{where}</div>}
        {meta && <div className="set-meta">{meta}</div>}
      </div>
      <SettingsTabs />
    </header>
  )
}

/** Selected camp/building live in the URL (?camp=&building=), shared by «Структура» and «Корпуса и подразделения». */
export function usePlace(camps: Camp[] | undefined) {
  const [params, setParams] = useSearchParams()
  const campParam = Number(params.get('camp')) || null
  const camp = camps?.find((c) => c.id === campParam) ?? camps?.[0]
  const buildingParam = Number(params.get('building')) || null
  const set = (patch: { camp?: number | null; building?: number | null }) =>
    setParams((p) => {
      const n = new URLSearchParams(p)
      for (const [k, v] of Object.entries(patch)) {
        if (v == null) n.delete(k)
        else n.set(k, String(v))
      }
      return n
    }, { replace: true })
  return { camp, buildingParam, set }
}
