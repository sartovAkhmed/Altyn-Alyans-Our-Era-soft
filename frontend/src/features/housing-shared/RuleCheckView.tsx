import { useTranslation } from 'react-i18next'
import { Spinner } from '@/brand/components'
import { ErrorBox } from '@/brand/components'
import type { CheckResult, RuleApplied, RuleViolation, RuleWarning } from './types'
import './housing.css'

/** Text of a rule: server text first, then the generic translated rule name. */
export function useRuleText() {
  const { t } = useTranslation()
  return (code: string, text?: string | null) => text || t(`common:rules.${code}`, { defaultValue: code })
}

/** "H2: в комнате ночная смена" */
export function formatRule(code: string | null | undefined, text: string | null | undefined): string {
  if (!code) return text ?? ''
  return text ? `${code}: ${text}` : code
}

export function ViolationList({ items }: { items: RuleViolation[] }) {
  const ruleText = useRuleText()
  return (
    <div>
      {items.map((v, i) => (
        <div key={`${v.rule_code}-${i}`} className="hs-rule hs-rule-hard">
          <span className="hs-rule-code">{v.rule_code}</span>
          <span>{ruleText(v.rule_code, v.text)}</span>
        </div>
      ))}
    </div>
  )
}

export function WarningList({ items }: { items: (RuleWarning | RuleApplied)[] }) {
  const { t } = useTranslation('housing')
  const ruleText = useRuleText()
  return (
    <div>
      {items.map((w, i) => {
        const code = 'rule_code' in w ? w.rule_code : w.code
        return (
          <div key={`${code}-${i}`} className="hs-rule">
            <span className="hs-rule-code">{code}</span>
            <span>{ruleText(code, w.text)}</span>
            <span className={`hs-rule-points ${w.points > 0 ? 'pos' : w.points < 0 ? 'neg' : 'muted'}`}>
              {w.points > 0 ? '+' : ''}
              {t('check.points', { count: w.points })}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** Result of POST stays/check: hard violations in red, soft warnings with points. */
export function RuleCheckView({ result, loading, error }: { result?: CheckResult; loading?: boolean; error?: unknown }) {
  const { t } = useTranslation('housing')
  if (loading)
    return (
      <div className="row muted">
        <Spinner /> {t('check.checking')}
      </div>
    )
  if (error) return <ErrorBox error={error} />
  if (!result) return null
  return (
    <div className="col" style={{ gap: 12 }}>
      {result.violations.length > 0 ? (
        <div className="alert alert-alarm">
          <div className="caps text-alarm" style={{ marginBottom: 4 }}>
            {t('check.violations')}
          </div>
          <ViolationList items={result.violations} />
        </div>
      ) : (
        <div className="alert alert-norm text-norm">{t('check.ok')}</div>
      )}
      {result.warnings.length > 0 && (
        <div>
          <div className="caps" style={{ marginBottom: 4 }}>
            {t('check.warnings')}
          </div>
          <WarningList items={result.warnings} />
        </div>
      )}
      {result.score != null && <div className="muted">{t('check.score', { score: result.score })}</div>}
    </div>
  )
}

/** Any soft-rule warning → reason is required (RULES 1.7; server answers 400 reason_required). */
export function needsReason(result: CheckResult | undefined): boolean {
  return !!result && result.warnings.length > 0
}
