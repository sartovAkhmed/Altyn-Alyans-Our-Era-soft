import { useTranslation } from 'react-i18next'
import { LANGS, setLanguage, type Lang } from '@/i18n'

const LABEL: Record<Lang, string> = { ru: 'RU', en: 'EN', ky: 'KG' }

/** Segmented RU / EN / KG switch: all three languages visible, one tap to change. */
export function LangSwitcher({ large = false }: { large?: boolean }) {
  const { i18n, t } = useTranslation()
  return (
    <div className={`lang-switch ${large ? 'lg' : ''}`} role="radiogroup" aria-label={t('language')}>
      {LANGS.map((l) => (
        <button key={l} type="button" role="radio" aria-checked={i18n.language === l} onClick={() => setLanguage(l)}>
          {LABEL[l]}
        </button>
      ))}
    </div>
  )
}
