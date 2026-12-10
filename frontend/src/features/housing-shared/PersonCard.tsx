import { useTranslation } from 'react-i18next'
import { Badge } from '@/brand/components'
import { Bed3DButton } from './People'
import type { Person } from './types'
import './housing.css'

export function ShiftMark({ shift }: { shift: string | null | undefined }) {
  const { t } = useTranslation('housing')
  if (shift !== 'DAY' && shift !== 'NIGHT') return null
  return (
    <span title={t(`common:shift.${shift}`)}>
      {t(`shiftShort.${shift}`)}
    </span>
  )
}

/** Compact person summary used on the floor map, decisions and bed card. */
export function PersonCard({ person, compact = false }: { person: Person; compact?: boolean }) {
  const { t } = useTranslation('housing')
  return (
    <div className="hs-person">
      <div className="row">
        <span className="hs-person-name">{person.full_name}</span>
        {person.type === 'guest' && <Badge tone="orange">{t('person.guest')}</Badge>}
      </div>
      <div className="hs-person-meta">
        {person.tab_number && (
          <span>
            {t('person.tab')} {person.tab_number}
          </span>
        )}
        {person.type === 'guest' && person.external_id && <span>{person.external_id}</span>}
        <span>{t(`common:sex.${person.sex}`)}</span>
        <ShiftMark shift={person.shift} />
        {person.department && <span>{person.department}</span>}
        {!compact && person.category && <span>{t(`common:category.${person.category}`)}</span>}
        {!compact && person.rotation_group && (
          <span>
            {t('person.group')} {person.rotation_group}
          </span>
        )}
        {!compact && person.position && <span>{person.position}</span>}
        {person.organization && <span>{person.organization}</span>}
        {person.bed_code && <span className="hs-code-badge">{person.bed_code}</span>}
        {person.bed_code && <Bed3DButton code={person.bed_code} />}
      </div>
    </div>
  )
}
