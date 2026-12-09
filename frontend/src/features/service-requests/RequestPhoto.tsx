import { Loading } from '@/brand/components'
import { useRequestPhoto } from './hooks'

export function RequestPhoto({ id, alt }: { id: number; alt: string }) {
  const { src, failed } = useRequestPhoto(id)
  if (failed) return <div className="muted">—</div>
  if (!src) return <Loading />
  return <img src={src} alt={alt} style={{ width: '100%', maxHeight: '70vh', objectFit: 'contain', borderRadius: 12, display: 'block' }} />
}
