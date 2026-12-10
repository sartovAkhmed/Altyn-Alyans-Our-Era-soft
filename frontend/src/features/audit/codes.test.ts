import i18n from '@/i18n'
import { AUDIT_ACTIONS, actionLabel, objectLink, objectName } from './codes'

test('every known action code reads as text, not as a code', async () => {
  await i18n.changeLanguage('ru')
  for (const code of AUDIT_ACTIONS) expect(actionLabel(code)).not.toBe(code)
  expect(actionLabel('bed.set_status')).toBe('Изменён статус койки')
})

test('a new code falls back to «object: verb»', async () => {
  await i18n.changeLanguage('ru')
  expect(actionLabel('floor.set_status')).toBe('Этаж: изменение статуса')
  expect(actionLabel('mystery.thing')).toBe('mystery.thing')
})

test('all languages have the same audit action keys', () => {
  const keys = (lang: string) => Object.keys(i18n.getResourceBundle(lang, 'audit').actions).sort()
  expect(keys('en')).toEqual(keys('ru'))
  expect(keys('ky')).toEqual(keys('ru'))
})

test('object is named by its label and opens on the floor map', async () => {
  await i18n.changeLanguage('ru')
  expect(objectName({ object_type: 'camps.bed', object_id: '38', object_label: 'П1-209-2' })).toBe('Койка П1-209-2')
  expect(objectName({ object_type: 'camps.bed', object_id: '38' })).toBe('Койка №38')
  expect(objectLink({ floor: 3, room: 7, bed: 38 })).toBe('/floor-map?floor=3&room=7&bed=38')
  expect(objectLink({ person: 'employee:5' })).toBe('/floor-map?person=employee%3A5')
  expect(objectLink(null)).toBeNull()
})
