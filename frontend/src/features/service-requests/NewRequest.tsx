import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { Button, ErrorBox } from '@/brand/components'
import { useMyBed } from '@/features/sports-worker/hooks'
import { Logo } from '@/brand/components'
import { useOnline } from '@/offline/useCachedQuery'
import { CATEGORIES, MAX_DESCRIPTION, PHOTO_TYPES, photoProblem } from './helpers'
import { useCreateRequest } from './hooks'
import type { Category } from './types'

/** "Что случилось?": category tiles, description, optional photo, place from the current bed (docs/design, screen 4). */
export default function NewRequest() {
  const { t } = useTranslation('requests')
  const nav = useNavigate()
  const online = useOnline()
  const bed = useMyBed()
  const create = useCreateRequest()
  const [category, setCategory] = useState<Category | null>(null)
  const [description, setDescription] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo])
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  const place = bed.data?.stay?.bed.room_code
  const ready = !!category && description.trim().length > 0 && online

  const onFile = (file: File | undefined) => {
    setPhotoError(null)
    if (!file) return
    const problem = photoProblem(file)
    if (problem) {
      setPhotoError(t(`photo.${problem}`))
      return
    }
    setPhoto(file)
  }

  return (
    <>
      <header className="worker-top">
        <div className="worker-top-row">
          <Link to=".." relative="path" aria-label={t('back')} style={{ width: 56, height: 56, borderRadius: 999, background: 'var(--c-dark)', color: 'var(--c-white)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M15 6l-6 6 6 6" /></svg>
          </Link>
          <h1>{t('whatHappened')}</h1>
          <Logo variant="gradient" height={35} />
        </div>
      </header>
      <div className="worker-body">
        {!online && <div className="alert">{t('needOnline')}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }} role="radiogroup" aria-label={t('categoryLabel')}>
          {CATEGORIES.map((c) => {
            const on = category === c
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setCategory(c)}
                style={{ minHeight: 72, borderRadius: 20, padding: '12px 16px', border: 0, textAlign: 'left', fontFamily: 'inherit', fontSize: 18, fontWeight: 500, lineHeight: 1.2, cursor: 'pointer', background: on ? 'var(--c-black)' : 'var(--c-white)', color: on ? 'var(--c-primary)' : 'var(--c-black)' }}
              >
                {t(`category.${c}`)}
              </button>
            )
          })}
        </div>
        <label className="worker-list" style={{ padding: '14px 16px', minHeight: 110, display: 'flex', flexDirection: 'column', gap: 6, borderRadius: 20 }}>
          <span className="muted" style={{ fontSize: 16 }}>{t('what')}</span>
          <textarea
            value={description}
            maxLength={MAX_DESCRIPTION}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            style={{ border: 0, outline: 0, resize: 'none', font: 'inherit', background: 'transparent', color: 'var(--c-black)' }}
          />
        </label>
        <div className="row" style={{ gap: 10, alignItems: 'stretch' }}>
          <input ref={fileRef} type="file" accept={PHOTO_TYPES.join(',')} hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="btn btn-secondary grow" style={{ background: 'var(--c-white)', boxShadow: 'none', gap: 8, minWidth: 0 }} onClick={() => (photo ? setPhoto(null) : fileRef.current?.click())}>
            {preview ? <img src={preview} alt="" style={{ width: 32, height: 32, borderRadius: 8, objectFit: 'cover' }} /> : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
            )}
            {photo ? t('photo.remove') : t('photo.add')}
          </button>
          <div className="btn btn-secondary grow" style={{ background: 'var(--c-white)', boxShadow: 'none', cursor: 'default', minWidth: 0, flexDirection: 'column', gap: 0, lineHeight: 1.15 }}>
            <span className="muted" style={{ fontSize: 14 }}>{t('place')}</span>
            <span>{place ? t('placeRoom', { code: place }) : '—'}</span>
          </div>
        </div>
        {photoError && <div className="alert alert-alarm">{photoError}</div>}
        {create.error && <ErrorBox error={create.error} />}
        <div className="grow" />
        {!ready && online && <div className="muted" style={{ textAlign: 'center', fontSize: 16 }}>{t('sendHint')}</div>}
        <Button size="lg" disabled={!ready} loading={create.isPending} onClick={() => category && create.mutate({ category, description: description.trim(), photo }, { onSuccess: () => nav('..', { relative: 'path' }) })}>
          {t('send')}
        </Button>
      </div>
    </>
  )
}
