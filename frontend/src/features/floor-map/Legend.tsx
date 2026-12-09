import { useTranslation } from 'react-i18next'
import { colors } from '@/brand/tokens'
import { LEGEND } from './bedStyle'

export function Cross({ color }: { color: string }) {
  return (
    <svg className="fm-bed-cross" viewBox="0 0 10 10" preserveAspectRatio="none" aria-hidden>
      <line x1="0" y1="0" x2="10" y2="10" stroke={color} strokeWidth="1" />
      <line x1="10" y1="0" x2="0" y2="10" stroke={color} strokeWidth="1" />
    </svg>
  )
}

export function Legend() {
  const { t } = useTranslation('housing')
  return (
    <div className="fm-legend" aria-label="legend">
      {LEGEND.map((l) => (
        <span key={l.key} className="fm-legend-item">
          <span className="fm-legend-swatch" style={{ background: l.fill, borderColor: l.stroke }}>
            {l.crossed && <Cross color={colors.white} />}
          </span>
          {t(`bedState.${l.key}`)}
        </span>
      ))}
      <span className="fm-legend-item">
        <span className="fm-legend-swatch" style={{ background: colors.darkGray, borderColor: colors.lightGray, borderStyle: 'dashed' }} />
        {t('bedState.proposed')}
      </span>
      <span className="fm-legend-item">
        <span className="fm-legend-swatch" style={{ background: colors.white, borderColor: colors.norm }} />
        {t('floorMap:legend.allowed')}
      </span>
    </div>
  )
}
