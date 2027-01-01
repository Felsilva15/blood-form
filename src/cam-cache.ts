import type { CamPlan } from './engine'

// Optional browser-local motion cache. Keep the portable document small and
// require the kernel to regenerate and compare the path on every restore.
type Entry = { key: string; revision: string; path: CamPlan['path']; saved: number }
function openCache(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('bloodform:simulation:1', 1)
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore('paths', { keyPath: 'key' })
      store.createIndex('saved', 'saved')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
export async function cachePath(key: string, result: CamPlan) {
  if (!result.setup) return
  const entry: Entry = { key, revision: result.setup.revision, path: result.path, saved: Date.now() }
  const db = await openCache()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('paths', 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      const table = tx.objectStore('paths')
      table.put(entry)
      const request = table.index('saved').getAllKeys()
      request.onsuccess = () => {
        for (const old of request.result.slice(0, -16)) table.delete(old)
      }
    })
  } finally {
    db.close()
  }
}
export async function savedPath(key: string) {
  const db = await openCache()
  try {
    return await new Promise<Entry | undefined>((resolve, reject) => {
      const request = db.transaction('paths').objectStore('paths').get(key)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}
