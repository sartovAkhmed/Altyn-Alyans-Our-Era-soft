import { useTranslation } from 'react-i18next'
import { Navigate, Route, Routes } from 'react-router-dom'
import { PageHeader } from '@/brand/components'
import Mapping from './Mapping'
import { SettingsTabs } from './SettingsTabs'
import Tree from './Tree'

export default function StructurePage() {
  const { t } = useTranslation('structure')
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <SettingsTabs />
      <Routes>
        <Route index element={<Tree />} />
        <Route path="plan" element={<Navigate to="/structure" replace />} />
        <Route path="mapping" element={<Mapping />} />
      </Routes>
    </>
  )
}
