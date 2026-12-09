import { listQueue } from './queue'
export { cacheGet, cacheSet } from './db'
export async function listQueueSafe() {
  try {
    return await listQueue()
  } catch {
    return []
  }
}
