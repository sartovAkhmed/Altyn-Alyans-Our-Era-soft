// Response shapes of the service-requests API (docs/API.md, section "Заявки").
export type Category = 'broken' | 'water_heat' | 'cleaning' | 'bedding' | 'noise' | 'other'
export type RequestStatus = 'accepted' | 'in_progress' | 'done' | 'cancelled'

export type ServiceRequest = {
  id: number
  category: Category
  description: string
  status: RequestStatus
  location: string
  has_photo: boolean
  author_name: string
  camp: number | null
  camp_name: string | null
  resolution_comment: string
  created_at: string
  updated_at: string
  done_at: string | null
}
