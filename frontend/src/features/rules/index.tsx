import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Badge, Button, Card, ErrorBox, Loading, PageHeader } from '@/brand/components'
import { SettingsTabs } from '@/features/structure/SettingsTabs'
import { usePatchRule, useRuleConfigs, type RuleConfig } from './api'

function RuleRow({ rule }: { rule: RuleConfig }) {
  const { t } = useTranslation('rulesAdmin')
  const patch = usePatchRule()
  const [weight, setWeight] = useState(String(rule.weight))
  const dirty = Number(weight) !== rule.weight
  return (
    <>
      <tr style={{ opacity: rule.enabled ? 1 : 0.55 }}>
        <td><Badge tone="yellow">{rule.code}</Badge></td>
        <td>
          {t(`common:rules.${rule.code}`, { defaultValue: rule.code })}
          {rule.code === 'S1' && <div><Link to="/structure/mapping">{t('mappingLink')}</Link></div>}
        </td>
        <td><input type="checkbox" aria-label={t('enabled')} checked={rule.enabled} onChange={(e) => patch.mutate({ code: rule.code, enabled: e.target.checked })} /></td>
        <td><input type="checkbox" aria-label={t('hard')} checked={rule.is_hard} disabled={!rule.enabled} onChange={(e) => patch.mutate({ code: rule.code, is_hard: e.target.checked })} /></td>
        <td>
          <div className="row">
            <input className="input" type="number" style={{ width: 90 }} value={weight} disabled={!rule.enabled || rule.is_hard} onChange={(e) => setWeight(e.target.value)} />
            {dirty && <Button size="sm" loading={patch.isPending} onClick={() => patch.mutate({ code: rule.code, weight: Number(weight) })}>{t('common:save')}</Button>}
          </div>
        </td>
      </tr>
      {patch.error && <tr><td colSpan={5}><ErrorBox error={patch.error} /></td></tr>}
    </>
  )
}

export default function RulesPage() {
  const { t } = useTranslation('rulesAdmin')
  const q = useRuleConfigs()
  return (
    <>
      <PageHeader title={t('structure:title')} subtitle={t('structure:subtitle')} />
      <SettingsTabs />
      <p className="muted" style={{ margin: '0 0 16px' }}>{t('subtitle')}</p>
      <ErrorBox error={q.error} />
      {q.isLoading && <Loading />}
      {q.data && (
        <Card>
          <table className="table">
            <thead>
              <tr><th>{t('code')}</th><th>{t('rule')}</th><th>{t('enabled')}</th><th>{t('hard')}</th><th>{t('weight')}</th></tr>
            </thead>
            <tbody>{q.data.map((r) => <RuleRow key={r.code} rule={r} />)}</tbody>
          </table>
          <div className="muted" style={{ marginTop: 8 }}>{t('hint')}</div>
        </Card>
      )}
    </>
  )
}
