import type { Mix } from './lib/presets'
import type { SoundKind } from './lib/elevenlabs'

const DB_NAME = 'sleepy'
const DB_VERSION = 1

export type StoredSound = {
  id: string
  name: string
  kind: SoundKind
  prompt: string
  gain: number
  createdAt: number
  blob: Blob
}

export type RecentVideo = {
  videoId: string
  title: string
  author: string
  thumb: string
  addedAt: number
}

export type SessionState = {
  master: number
  timer: number
  activeMixName: string | null
  layers: { id: string; on: boolean; volume: number; frequency: number }[]
}

export type UiState = {
  bannerDismissed: boolean
  videoVolume: number
}

type Memory = {
  kv: Map<string, unknown>
  mixes: Map<string, Mix>
  sounds: Map<string, StoredSound>
  recents: Map<string, RecentVideo>
}

const memory: Memory = {
  kv: new Map(),
  mixes: new Map(),
  sounds: new Map(),
  recents: new Map(),
}

let dbPromise: Promise<IDBDatabase> | null = null
let memoryOnly = false

function openDb(): Promise<IDBDatabase> {
  if (memoryOnly) return Promise.reject(new Error('memory'))
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
        if (!db.objectStoreNames.contains('mixes')) db.createObjectStore('mixes', { keyPath: 'id' })
        if (!db.objectStoreNames.contains('sounds')) db.createObjectStore('sounds', { keyPath: 'id' })
        if (!db.objectStoreNames.contains('recents')) db.createObjectStore('recents', { keyPath: 'videoId' })
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => {
        memoryOnly = true
        reject(request.error)
      }
    })
  }
  return dbPromise
}

async function withStore<T>(
  name: 'kv' | 'mixes' | 'sounds' | 'recents',
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode)
    const request = fn(tx.objectStore(name))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function storageAvailable(): Promise<boolean> {
  try {
    await openDb()
    return true
  } catch {
    memoryOnly = true
    return false
  }
}

export async function readKv<T>(key: string): Promise<T | null> {
  if (memoryOnly) return (memory.kv.get(key) as T) ?? null
  try {
    const value = await withStore<T | undefined>('kv', 'readonly', (store) => store.get(key))
    return value ?? null
  } catch {
    memoryOnly = true
    return (memory.kv.get(key) as T) ?? null
  }
}

export async function writeKv(key: string, value: unknown): Promise<void> {
  memory.kv.set(key, value)
  if (memoryOnly) return
  try {
    await withStore('kv', 'readwrite', (store) => store.put(value, key))
  } catch {
    memoryOnly = true
  }
}

export async function getSecret(which: 'eleven' | 'youtube'): Promise<string | null> {
  const secrets = await readKv<{ eleven?: string; youtube?: string }>('secrets')
  const value = secrets?.[which]?.trim()
  return value || null
}

export async function setSecret(which: 'eleven' | 'youtube', value: string | null): Promise<void> {
  const secrets = (await readKv<{ eleven?: string; youtube?: string }>('secrets')) ?? {}
  if (value) secrets[which] = value
  else delete secrets[which]
  await writeKv('secrets', secrets)
}

export async function listMixes(): Promise<Mix[]> {
  if (memoryOnly) return [...memory.mixes.values()]
  try {
    const all = await withStore<Mix[]>('mixes', 'readonly', (store) => store.getAll())
    return all ?? []
  } catch {
    memoryOnly = true
    return [...memory.mixes.values()]
  }
}

export async function saveMix(mix: Mix): Promise<void> {
  memory.mixes.set(mix.id, mix)
  if (memoryOnly) return
  try {
    await withStore('mixes', 'readwrite', (store) => store.put(mix))
  } catch {
    memoryOnly = true
  }
}

export async function deleteMix(id: string): Promise<void> {
  memory.mixes.delete(id)
  if (memoryOnly) return
  try {
    await withStore('mixes', 'readwrite', (store) => store.delete(id))
  } catch {
    memoryOnly = true
  }
}

export async function clearMixes(): Promise<void> {
  memory.mixes.clear()
  if (memoryOnly) return
  try {
    await withStore('mixes', 'readwrite', (store) => store.clear())
  } catch {
    memoryOnly = true
  }
}

export async function listSounds(): Promise<StoredSound[]> {
  if (memoryOnly) return [...memory.sounds.values()]
  try {
    const all = await withStore<StoredSound[]>('sounds', 'readonly', (store) => store.getAll())
    return all ?? []
  } catch {
    memoryOnly = true
    return [...memory.sounds.values()]
  }
}

export async function saveSound(sound: StoredSound): Promise<void> {
  memory.sounds.set(sound.id, sound)
  if (memoryOnly) return
  try {
    await withStore('sounds', 'readwrite', (store) => store.put(sound))
  } catch {
    memoryOnly = true
  }
}

export async function deleteSound(id: string): Promise<void> {
  memory.sounds.delete(id)
  if (memoryOnly) return
  try {
    await withStore('sounds', 'readwrite', (store) => store.delete(id))
  } catch {
    memoryOnly = true
  }
}

export async function clearSounds(): Promise<void> {
  memory.sounds.clear()
  if (memoryOnly) return
  try {
    await withStore('sounds', 'readwrite', (store) => store.clear())
  } catch {
    memoryOnly = true
  }
}

export async function listRecents(): Promise<RecentVideo[]> {
  if (memoryOnly) return [...memory.recents.values()]
  try {
    const all = await withStore<RecentVideo[]>('recents', 'readonly', (store) => store.getAll())
    return all ?? []
  } catch {
    memoryOnly = true
    return [...memory.recents.values()]
  }
}

export async function saveRecent(video: RecentVideo): Promise<void> {
  memory.recents.set(video.videoId, video)
  if (memoryOnly) return
  try {
    await withStore('recents', 'readwrite', (store) => store.put(video))
  } catch {
    memoryOnly = true
  }
}
