import { useTranslation } from 'react-i18next'
import { Route, Routes } from 'react-router-dom'
import { PageHeader } from '@/brand/components'
import Mapping from './Mapping'
import { SettingsTabs } from './SettingsTabs'
import PlanEditor from './PlanEditor'
import Tree from './Tree'

export default function StructurePage() {
  const { t } = useTranslation('structure')
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <SettingsTabs />
      <Routes>
        <Route index element={<Tree />} />
        <Route path="plan" element={<PlanEditor />} />
        <Route path="mapping" element={<Mapping />} />
      </Routes>
    </>
  )
}
