import i18n from '@/i18n'

test('notification text nests the translated category', () => {
  i18n.changeLanguage('ru')
  expect(i18n.t('requests:notify.status.done', { category: 'broken' })).toBe('Заявка «Сломалось» выполнена')
  expect(i18n.t('requests:notify.new', { category: 'water_heat', location: 'П1-201' })).toBe('Новая заявка: Вода, тепло · П1-201')
})

test('all languages have the same request keys', () => {
  const keys = (lang: string) => Object.keys(i18n.getResourceBundle(lang, 'requests')).sort()
  expect(keys('en')).toEqual(keys('ru'))
  expect(keys('ky')).toEqual(keys('ru'))
})
