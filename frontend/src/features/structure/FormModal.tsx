import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, ErrorBox, Field, Modal } from '@/brand/components'

export type FieldSpec = { key: string; label: string; type?: 'text' | 'number' | 'checkbox'; required?: boolean }

/** Small generic create/edit form in a modal. */
export function FormModal({
  title,
  fields,
  initial,
  onSubmit,
  onClose,
  pending,
  error,
}: {
  title: string
  fields: FieldSpec[]
  initial: Record<string, unknown>
  onSubmit: (values: Record<string, unknown>) => void
  onClose: () => void
  pending?: boolean
  error?: unknown
}) {
  const { t } = useTranslation()
  const [v, setV] = useState<Record<string, unknown>>(initial)
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>{t('cancel')}</Button>
          <Button type="submit" form="structure-form" loading={pending}>{t('save')}</Button>
        </>
      }
    >
      <form
        id="structure-form"
        className="col"
        onSubmit={(e) => {
          e.preventDefault()
          const out: Record<string, unknown> = {}
          for (const f of fields) out[f.key] = f.type === 'number' ? (v[f.key] === '' || v[f.key] == null ? null : Number(v[f.key])) : v[f.key]
          onSubmit(out)
        }}
      >
        {fields.map((f) =>
          f.type === 'checkbox' ? (
            <label key={f.key} className="row">
              <input type="checkbox" checked={!!v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.checked })} /> {f.label}
            </label>
          ) : (
            <Field key={f.key} label={f.label}>
              <input className="input" type={f.type ?? 'text'} required={f.required} value={(v[f.key] as string | number | undefined) ?? ''} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
            </Field>
          ),
        )}
        <ErrorBox error={error} />
      </form>
    </Modal>
  )
}
