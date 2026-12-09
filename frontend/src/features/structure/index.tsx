import { Navigate, Route, Routes } from 'react-router-dom'
import Mapping from './Mapping'
import Tree from './Tree'

export default function StructurePage() {
  return (
    <>
      <Routes>
        <Route index element={<Tree />} />
        <Route path="plan" element={<Navigate to="/structure" replace />} />
        <Route path="mapping" element={<Mapping />} />
      </Routes>
    </>
  )
}
