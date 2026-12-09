import { Route, Routes } from 'react-router-dom'
import BatchReport from './BatchReport'
import ImportList from './ImportList'

export default function ImportsPage() {
  return (
    <Routes>
      <Route index element={<ImportList />} />
      <Route path=":id" element={<BatchReport />} />
    </Routes>
  )
}
