// Dashboard → building in 3D: a quick look at the whole корпус without leaving the overview.
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Button, Loading, Modal } from '@/brand/components'
import { Building3DPreview } from '@/features/dorm-3d/Preview'
import { loadSavedSelection, saveSelection, todayISO, useBuildings } from '@/features/housing-shared'

export type BuildingRef = { campId: number; code: string; occupied: number; beds: number; free: number }

export function BuildingSheet({ value, onClose }: { value: BuildingRef | null; onClose: () => void }) {
  const { t } = useTranslation('dashboard')
  const navigate = useNavigate()
  const buildings = useBuildings(value?.campId ?? null)
  const b = buildings.data?.find((x) => x.code === value?.code)
  // Both views open on the building that was clicked, not on the last one used there.
  const open = (path: '/dorm-3d' | '/floor-map') => {
    if (!value || !b) return navigate(path)
    const same = loadSavedSelection().building === b.id
    saveSelection({ camp: value.campId, building: b.id, floor: same ? loadSavedSelection().floor : null })
    navigate(path === '/floor-map' ? `/floor-map?camp=${value.campId}&building=${b.id}` : path)
  }
  return (
    <Modal
      wide
      open={!!value}
      onClose={onClose}
      title={value ? t('building3d.title', { code: value.code }) : ''}
      footer={
        <>
          <Button variant="secondary" onClick={() => open('/dorm-3d')}>{t('building3d.open3d')}</Button>
          <Button onClick={() => open('/floor-map')}>{t('building3d.openPlan')}</Button>
        </>
      }
    >
      {value && (
        <div className="sheet-summary">
          <div><span>{t('legendTaken')}:</span> {value.occupied}</div>
          <div><span>{t('freeNow')}:</span> {value.free}</div>
          <div><span>{t('beds')}:</span> {value.beds}</div>
        </div>
      )}
      {b ? <Building3DPreview buildingId={b.id} date={todayISO()} /> : <Loading />}
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>{t('building3d.hint')}</p>
    </Modal>
  )
}
