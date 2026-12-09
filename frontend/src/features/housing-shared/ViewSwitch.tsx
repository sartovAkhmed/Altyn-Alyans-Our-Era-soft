// One dormitory, two views: the editable floor plan and the 3D building. Switching keeps the date.
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

const VIEWS = [
  { to: '/floor-map', key: 'plan' },
  { to: '/dorm-3d', key: 'model' },
] as const

export function ViewSwitch() {
  const { t } = useTranslation('common')
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const date = params.get('date')
  return (
    <div className="view-switch" role="tablist" aria-label={t('dormViews.label')}>
      {VIEWS.map((v) => (
        <button
          key={v.key}
          type="button"
          role="tab"
          aria-selected={pathname.startsWith(v.to)}
          onClick={() => navigate(date ? `${v.to}?date=${date}` : v.to)}
        >
          <span className={`view-switch-ico ${v.key}`} aria-hidden />
          <span>
            <b>{t(`dormViews.${v.key}`)}</b>
            <small>{t(`dormViews.${v.key}Hint`)}</small>
          </span>
        </button>
      ))}
    </div>
  )
}
