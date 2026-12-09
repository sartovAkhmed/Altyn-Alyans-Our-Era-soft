// «Настройки лагеря»: structure (with 3D and floor plans), building-to-department mapping and (superadmin) housing rules.
import { useTranslation } from 'react-i18next'
import { NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '@/app/auth'

export function SettingsTabs() {
  const { t } = useTranslation('structure')
  const { me } = useAuth()
  const { search } = useLocation()
  const keep = new URLSearchParams(search)
  keep.delete('building')
  const q = keep.toString() ? `?${keep}` : ''
  const tab = ({ isActive }: { isActive: boolean }) => (isActive ? 'on' : '')
  return (
    <nav className="set-tabs" aria-label={t('title')}>
      <NavLink end to={`/structure${q}`} className={tab}>{t('tabs.tree')}</NavLink>
      <NavLink to={`/structure/mapping${q}`} className={tab}>{t('tabs.mapping')}</NavLink>
      {me?.role === 'superadmin' && <NavLink to="/rules" className={tab}>{t('tabs.rules')}</NavLink>}
    </nav>
  )
}
