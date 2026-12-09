// «Настройки лагеря»: structure, floor plans, building-to-department mapping and (superadmin) housing rules in one place.
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router-dom'
import { useAuth } from '@/app/auth'

export function SettingsTabs() {
  const { t } = useTranslation('structure')
  const { me } = useAuth()
  const tab = ({ isActive }: { isActive: boolean }) => `tab ${isActive ? 'active' : ''}`
  return (
    <div className="tabs tabs-boxed">
      <NavLink end to="/structure" className={tab}>{t('tabs.tree')}</NavLink>
      <NavLink to="/structure/plan" className={tab}>{t('tabs.plan')}</NavLink>
      <NavLink to="/structure/mapping" className={tab}>{t('tabs.mapping')}</NavLink>
      {me?.role === 'superadmin' && <NavLink to="/rules" className={tab}>{t('tabs.rules')}</NavLink>}
    </div>
  )
}
