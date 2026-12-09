import { useTranslation } from 'react-i18next'
import { NavLink, Route, Routes } from 'react-router-dom'
import { PageHeader } from '@/brand/components'
import Mapping from './Mapping'
import PlanEditor from './PlanEditor'
import Tree from './Tree'

export default function StructurePage() {
  const { t } = useTranslation('structure')
  const tab = ({ isActive }: { isActive: boolean }) => `tab ${isActive ? 'active' : ''}`
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <div className="tabs" style={{ marginBottom: 16, background: 'var(--c-white)', padding: 4, borderRadius: 'var(--r-md)' }}>
        <NavLink end to="/structure" className={tab}>{t('tabs.tree')}</NavLink>
        <NavLink to="/structure/plan" className={tab}>{t('tabs.plan')}</NavLink>
        <NavLink to="/structure/mapping" className={tab}>{t('tabs.mapping')}</NavLink>
      </div>
      <Routes>
        <Route index element={<Tree />} />
        <Route path="plan" element={<PlanEditor />} />
        <Route path="mapping" element={<Mapping />} />
      </Routes>
    </>
  )
}
