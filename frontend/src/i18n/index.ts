// i18n: RU (default), EN, KG. Translations are split by namespace = feature to avoid merge conflicts:
//   src/i18n/locales/<lang>/<namespace>.json
// Use: const { t } = useTranslation('floorMap'); t('title')   or   t('common:save')
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

export const LANGS = ['ru', 'en', 'ky'] as const
export type Lang = (typeof LANGS)[number]

const modules = import.meta.glob('./locales/*/*.json', { eager: true }) as Record<string, { default: Record<string, unknown> }>

const resources: Record<string, Record<string, Record<string, unknown>>> = {}
for (const [path, mod] of Object.entries(modules)) {
  const m = /\.\/locales\/([^/]+)\/([^/]+)\.json$/.exec(path)
  if (!m) continue
  const [, lang, ns] = m
  resources[lang] ??= {}
  resources[lang][ns] = mod.default
}

const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('vakhta.lang') : null

void i18n.use(initReactI18next).init({
  resources,
  lng: saved && (LANGS as readonly string[]).includes(saved) ? saved : 'ru',
  fallbackLng: 'ru',
  defaultNS: 'common',
  ns: Object.keys(resources.ru ?? { common: {} }),
  interpolation: { escapeValue: false },
  returnNull: false,
})

export function setLanguage(lang: Lang) {
  localStorage.setItem('vakhta.lang', lang)
  void i18n.changeLanguage(lang)
  document.documentElement.lang = lang
}

export default i18n
