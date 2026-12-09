import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, ErrorBox, Field, Modal } from '@/brand/components'
import { useCamps, useDepartments } from '@/features/structure/api'
import { useDeactivate, useLinkEmail, useSaveEmployee, type Employee, type EmployeeInput } from './api'
import { overriddenFields } from './helpers'

export function EmployeeModal({ employee, onClose }: { employee: Employee | null; onClose: () => void }) {
  const { t } = useTranslation('staff')
  const camps = useCamps()
  const departments = useDepartments()
  const save = useSaveEmployee()
  const deactivate = useDeactivate()
  const link = useLinkEmail()
  const [warnings, setWarnings] = useState<string[]>([])
  const [reason, setReason] = useState('')
  const [askDeactivate, setAskDeactivate] = useState(false)
  const [email, setEmail] = useState(employee?.email ?? '')
  const [f, setF] = useState<Partial<EmployeeInput>>(
    employee
      ? { tab_number: employee.tab_number, full_name: employee.full_name, sex: employee.sex, department: employee.department_id, position: employee.position, category: employee.category, camp: employee.camp_id, shift: employee.shift, rotation_group: employee.rotation_group }
      : { sex: 'M', category: 'WORKER', shift: 'DAY' },
  )
  const set = (k: keyof EmployeeInput, v: unknown) => setF({ ...f, [k]: v })
  const over = employee ? overriddenFields(employee) : []

  return (
    <Modal open onClose={onClose} title={employee ? `${employee.tab_number} · ${employee.full_name}` : t('newEmployee')} footer={<Button variant="secondary" onClick={onClose}>{t('common:close')}</Button>}>
      {employee && !employee.is_active && <div className="alert alert-alarm" style={{ marginBottom: 12 }}>{t('inactive')}</div>}
      {over.length > 0 && (
        <div className="row wrap" style={{ marginBottom: 12 }}>
          <Badge tone="yellow">{t('manualOverrides')}</Badge>
          {over.map((k) => <Badge key={k}>{k}</Badge>)}
        </div>
      )}
      {employee && (
        <div className="muted" style={{ marginBottom: 12 }}>
          {t('bed')}: {employee.bed_code ?? '—'} · {t('partner')}: {employee.partner ? `${employee.partner.full_name} (${employee.partner.tab_number})` : '—'}
        </div>
      )}
      <form
        className="col"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate({ ...f, id: employee?.id } as Partial<EmployeeInput> & { id?: number }, { onSuccess: (r) => { if (r.warnings?.length) setWarnings(r.warnings.map((w) => w.text)); else onClose() } })
        }}
      >
        <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
          <Field label={t('tabNumber')}><input className="input" required value={f.tab_number ?? ''} onChange={(e) => set('tab_number', e.target.value)} /></Field>
          <Field label={t('fullName')}><input className="input" required value={f.full_name ?? ''} onChange={(e) => set('full_name', e.target.value)} /></Field>
          <Field label={t('sex')}>
            <select className="select" value={f.sex} onChange={(e) => set('sex', e.target.value)}>
              <option value="M">{t('common:sex.M')}</option>
              <option value="F">{t('common:sex.F')}</option>
            </select>
          </Field>
          <Field label={t('department')}>
            <select className="select" value={f.department ?? ''} onChange={(e) => set('department', e.target.value ? Number(e.target.value) : null)}>
              <option value="">—</option>
              {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label={t('position')}><input className="input" value={f.position ?? ''} onChange={(e) => set('position', e.target.value)} /></Field>
          <Field label={t('category')}>
            <select className="select" value={f.category} onChange={(e) => set('category', e.target.value)}>
              <option value="ITR">{t('common:category.ITR')}</option>
              <option value="WORKER">{t('common:category.WORKER')}</option>
            </select>
          </Field>
          <Field label={t('common:camp')}>
            <select className="select" required value={f.camp ?? ''} onChange={(e) => set('camp', Number(e.target.value))}>
              <option value="" />
              {camps.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label={t('shift')}>
            <select className="select" value={f.shift} onChange={(e) => set('shift', e.target.value)}>
              <option value="DAY">{t('common:shift.DAY')}</option>
              <option value="NIGHT">{t('common:shift.NIGHT')}</option>
            </select>
          </Field>
          <Field label={t('rotationGroup')}><input className="input" value={f.rotation_group ?? ''} onChange={(e) => set('rotation_group', e.target.value)} placeholder="3Б" /></Field>
          {!employee && <Field label={t('email')}><input className="input" type="email" onChange={(e) => set('email', e.target.value || null)} /></Field>}
        </div>
        <ErrorBox error={save.error} />
        {warnings.length > 0 && <div className="alert"><b>{t('saved')}</b>{warnings.map((w, i) => <div key={i}>{w}</div>)}</div>}
        <div><Button type="submit" loading={save.isPending}>{t('common:save')}</Button></div>
      </form>

      {employee && (
        <div className="col" style={{ marginTop: 16, borderTop: '1px solid var(--c-bed-free)', paddingTop: 16 }}>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <Field label={t('email')}><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Button variant="secondary" loading={link.isPending} disabled={!email} onClick={() => link.mutate({ id: employee.id, email })}>{t('linkEmail')}</Button>
            {link.isSuccess && <span className="text-norm">{t('linked')}</span>}
          </div>
          <ErrorBox error={link.error} />
          {employee.is_active && (
            <>
              {!askDeactivate ? (
                <div><Button variant="danger" onClick={() => setAskDeactivate(true)}>{t('deactivate')}</Button></div>
              ) : (
                <div className="col">
                  <div className="alert">{t('deactivateHint')}</div>
                  <Field label={t('common:reason')}><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
                  <ErrorBox error={deactivate.error} />
                  <div className="row">
                    <Button variant="danger" disabled={!reason.trim()} loading={deactivate.isPending} onClick={() => deactivate.mutate({ id: employee.id, reason }, { onSuccess: onClose })}>{t('deactivate')}</Button>
                    <Button variant="ghost" onClick={() => setAskDeactivate(false)}>{t('common:cancel')}</Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  )
}
