import { useTranslation } from 'react-i18next'
import { LANGS, setLanguage, type Lang } from '@/i18n'

const LABEL: Record<Lang, string> = { ru: 'RU', en: 'EN', ky: 'KG' }

export function LangSwitcher({ large = false }: { large?: boolean }) {
  const { i18n, t } = useTranslation()
  return (
    <select
      aria-label={t('language')}
      className="select"
      style={{ width: 'auto', minHeight: large ? 56 : 32, padding: '0 8px' }}
      value={i18n.language}
      onChange={(e) => setLanguage(e.target.value as Lang)}
    >
      {LANGS.map((l) => (
        <option key={l} value={l}>
          {LABEL[l]}
        </option>
      ))}
    </select>
  )
}
