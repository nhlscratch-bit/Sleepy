import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { engine, type EngineLayer } from './audio/engine'
import { gainForBuffer } from './audio/measure'
import { CATALOG, layerNames, type CatalogLayer } from './lib/catalog'
import { requestSound, type SoundKind } from './lib/elevenlabs'
import { PRESETS, type Mix } from './lib/presets'
import {
  clearMixes,
  clearSounds,
  deleteMix,
  deleteSound,
  getSecret,
  listMixes,
  listRecents,
  listSounds,
  readKv,
  saveMix,
  saveRecent,
  saveSound,
  setSecret,
  storageAvailable,
  writeKv,
  type RecentVideo,
  type SessionState,
  type StoredSound,
  type UiState,
} from './storage'

export type RuntimeLayer = CatalogLayer & {
  on: boolean
  volume: number
  frequency: number
  builtin: boolean
  blob?: Blob
  gain?: number
  loading?: boolean
  error?: string
}

export type TimerChoice = 0 | 15 | 30 | 60 | 90

export type Tab = 'mixer' | 'mixes' | 'watch' | 'settings'

export type CreateDraft = {
  prompt: string
  kind: SoundKind
  duration: number
  influence: number
  durationTouched: boolean
  name: string
  phase: 'idle' | 'loading' | 'ready' | 'error'
  error: string
  blob: Blob | null
  gain: number
  previewing: boolean
}

type Sheet =
  | null
  | { kind: 'save'; name: string }
  | { kind: 'rename'; id: string; name: string }
  | { kind: 'delete-mix'; id: string; name: string }
  | { kind: 'delete-sound'; id: string; name: string }
  | { kind: 'wipe'; target: 'mixes' | 'sounds' | 'keys' }

const EMPTY_DRAFT: CreateDraft = {
  prompt: '',
  kind: 'loop',
  duration: 22,
  influence: 0.3,
  durationTouched: false,
  name: '',
  phase: 'idle',
  error: '',
  blob: null,
  gain: 0.5,
  previewing: false,
}

function uid(): string {
  return crypto.randomUUID?.() ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function fresh(spec: CatalogLayer): RuntimeLayer {
  return {
    ...spec,
    on: false,
    volume: spec.kind === 'loop' ? 0.72 : 0.6,
    frequency: 0.35,
    builtin: true,
  }
}

function fromSound(sound: StoredSound): RuntimeLayer {
  return {
    id: sound.id,
    name: sound.name,
    detail: sound.kind === 'loop' ? 'Your loop' : 'Your one-shot',
    kind: sound.kind,
    group: 'custom',
    profile: 'custom',
    assets: [],
    on: false,
    volume: 0.7,
    frequency: 0.35,
    builtin: false,
    blob: sound.blob,
    gain: sound.gain,
  }
}

function toEngineLayer(layer: RuntimeLayer): EngineLayer {
  if (layer.blob) {
    const blob = layer.blob
    return {
      id: layer.id,
      kind: layer.kind,
      profile: layer.profile,
      volume: layer.volume,
      frequency: layer.frequency,
      assets: [{ key: layer.id, gain: layer.gain ?? 0.5, load: () => blob.arrayBuffer() }],
    }
  }
  return {
    id: layer.id,
    kind: layer.kind,
    profile: layer.profile,
    volume: layer.volume,
    frequency: layer.frequency,
    assets: layer.assets.map((asset) => ({
      key: asset.file,
      gain: asset.gain,
      load: async () => {
        const response = await fetch(`${import.meta.env.BASE_URL}sounds/${asset.file}`)
        if (!response.ok) throw new Error('missing')
        return response.arrayBuffer()
      },
    })),
  }
}

type Sleepy = ReturnType<typeof useSleepyState>

const SleepyContext = createContext<Sleepy | null>(null)

export function SleepyProvider({ children }: { children: ReactNode }) {
  const value = useSleepyState()
  return <SleepyContext.Provider value={value}>{children}</SleepyContext.Provider>
}

export function useSleepy(): Sleepy {
  const value = useContext(SleepyContext)
  if (!value) throw new Error('SleepyProvider missing')
  return value
}

function useSleepyState() {
  const [ready, setReady] = useState(false)
  const [storageWarning, setStorageWarning] = useState<string | null>(null)
  const [layers, setLayers] = useState<RuntimeLayer[]>(() => CATALOG.map(fresh))
  const [master, setMasterState] = useState(0.8)
  const [timer, setTimerState] = useState<TimerChoice>(0)
  const [timerRemaining, setTimerRemaining] = useState<number | null>(null)
  const [timerActive, setTimerActive] = useState(false)
  const [fading, setFading] = useState(false)
  const [running, setRunning] = useState(false)
  const [paused, setPaused] = useState(false)
  const [activeMixName, setActiveMixName] = useState<string | null>(null)
  const [mixes, setMixes] = useState<Mix[]>([])
  const [recents, setRecents] = useState<RecentVideo[]>([])
  const [hasElevenKey, setHasElevenKey] = useState(false)
  const [hasYouTubeKey, setHasYouTubeKey] = useState(false)
  const [tab, setTab] = useState<Tab>('mixer')
  const [stack, setStack] = useState<'root' | 'create'>('root')
  const [draft, setDraft] = useState<CreateDraft>(EMPTY_DRAFT)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [bannerDismissed, setBannerDismissed] = useState(false)
  const [videoVolume, setVideoVolumeState] = useState(0.35)
  const [notice, setNotice] = useState<string | null>(null)
  const [offline, setOffline] = useState(!navigator.onLine)

  const layersRef = useRef(layers)
  const masterRef = useRef(master)
  const timerRef = useRef(timer)
  const runningRef = useRef(running)
  const mixesRef = useRef(mixes)
  const draftRef = useRef(draft)
  const activeRef = useRef(activeMixName)
  const endsAt = useRef<number | null>(null)
  const remainingRef = useRef<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const noticeTimer = useRef(0)

  layersRef.current = layers
  masterRef.current = master
  timerRef.current = timer
  runningRef.current = running
  mixesRef.current = mixes
  draftRef.current = draft
  activeRef.current = activeMixName

  const names = useMemo(() => {
    const map = layerNames()
    for (const layer of layers) map.set(layer.id, layer.name)
    return map
  }, [layers])

  function notify(message: string) {
    setNotice(message)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2400)
  }

  function replaceLayers(next: RuntimeLayer[]) {
    layersRef.current = next
    setLayers(next)
  }

  function patchLayer(id: string, patch: Partial<RuntimeLayer>) {
    replaceLayers(layersRef.current.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)))
  }

  function sessionTitle() {
    return activeRef.current || 'Sleepy'
  }

  function publishSession(playing: boolean) {
    engine.setSession(sessionTitle(), playing)
  }

  function armIfNeeded() {
    if (timerRef.current === 0) return
    const ms = remainingRef.current ?? timerRef.current * 60 * 1000
    remainingRef.current = ms
    endsAt.current = Date.now() + ms
    setTimerRemaining(ms)
    setTimerActive(true)
    setFading(ms <= 12000)
    engine.armTimer(ms / 1000)
  }

  function freezeTimer() {
    if (endsAt.current) {
      remainingRef.current = Math.max(0, endsAt.current - Date.now())
      setTimerRemaining(remainingRef.current)
    }
    endsAt.current = null
    setTimerActive(false)
    setFading(false)
    engine.disarmTimer(true)
  }

  function finishTimer() {
    const next = layersRef.current.map((layer) => ({ ...layer, on: false, loading: false }))
    replaceLayers(next)
    setRunning(false)
    setPaused(false)
    setFading(false)
    setTimerActive(false)
    setTimerState(0)
    timerRef.current = 0
    remainingRef.current = null
    setTimerRemaining(null)
    endsAt.current = null
    publishSession(false)
    notify('The timer faded the mix out.')
  }

  async function startLayer(id: string) {
    const layer = layersRef.current.find((item) => item.id === id)
    if (!layer?.on) return
    try {
      await engine.playLayer(toEngineLayer(layer))
      const latest = layersRef.current.find((item) => item.id === id)
      if (!latest?.on) {
        engine.stopLayer(id)
        return
      }
      engine.setLayerVolume(id, latest.volume)
      engine.setLayerFrequency(id, latest.frequency)
      patchLayer(id, { loading: false, error: undefined })
    } catch {
      engine.stopLayer(id)
      patchLayer(id, {
        on: false,
        loading: false,
        error: "This sound isn't available right now.",
      })
    }
  }

  async function play() {
    const active = layersRef.current.filter((layer) => layer.on)
    if (active.length === 0) return
    await engine.unlock()
    engine.setMaster(masterRef.current)
    replaceLayers(layersRef.current.map((layer) => (layer.on ? { ...layer, loading: true, error: undefined } : layer)))
    setRunning(true)
    setPaused(false)
    await Promise.all(active.map((layer) => startLayer(layer.id)))
    if (!layersRef.current.some((layer) => layer.on)) {
      setRunning(false)
      publishSession(false)
      return
    }
    armIfNeeded()
    publishSession(true)
  }

  function pause() {
    for (const layer of layersRef.current) {
      if (layer.on) engine.stopLayer(layer.id)
    }
    engine.stopPreview()
    setRunning(false)
    setPaused(true)
    freezeTimer()
    publishSession(false)
  }

  async function toggle(id: string) {
    const layer = layersRef.current.find((item) => item.id === id)
    if (!layer) return
    setActiveMixName(null)
    if (layer.on) {
      engine.stopLayer(id)
      patchLayer(id, { on: false, loading: false })
      if (!layersRef.current.some((item) => item.on)) {
        setRunning(false)
        freezeTimer()
        publishSession(false)
      }
      return
    }
    patchLayer(id, { on: true, loading: true, error: undefined })
    await engine.unlock()
    engine.setMaster(masterRef.current)
    setRunning(true)
    setPaused(false)
    await startLayer(id)
    if (layersRef.current.some((item) => item.on)) {
      armIfNeeded()
      publishSession(true)
    }
  }

  function setVolume(id: string, volume: number) {
    setActiveMixName(null)
    patchLayer(id, { volume })
    engine.setLayerVolume(id, volume)
  }

  function setFrequency(id: string, frequency: number) {
    setActiveMixName(null)
    patchLayer(id, { frequency })
    engine.setLayerFrequency(id, frequency)
  }

  function setMaster(volume: number) {
    masterRef.current = volume
    setMasterState(volume)
    engine.setMaster(volume)
  }

  function chooseTimer(next: TimerChoice) {
    timerRef.current = next
    setTimerState(next)
    if (next === 0) {
      remainingRef.current = null
      setTimerRemaining(null)
      setTimerActive(false)
      setFading(false)
      engine.disarmTimer(true)
      return
    }
    remainingRef.current = next * 60 * 1000
    setTimerRemaining(remainingRef.current)
    if (runningRef.current) armIfNeeded()
  }

  async function allOn() {
    setActiveMixName(null)
    replaceLayers(
      layersRef.current.map((layer) => ({ ...layer, on: true, loading: true, error: undefined })),
    )
    await engine.unlock()
    engine.setMaster(masterRef.current)
    setRunning(true)
    setPaused(false)
    await Promise.all(layersRef.current.map((layer) => startLayer(layer.id)))
    armIfNeeded()
    publishSession(true)
  }

  function allOff() {
    for (const layer of layersRef.current) engine.stopLayer(layer.id)
    replaceLayers(layersRef.current.map((layer) => ({ ...layer, on: false, loading: false })))
    setRunning(false)
    setPaused(false)
    setActiveMixName(null)
    freezeTimer()
    publishSession(false)
  }

  async function loadMix(mix: Mix) {
    const byId = new Map(mix.layers.map((layer) => [layer.id, layer]))
    replaceLayers(
      layersRef.current.map((layer) => {
        const item = byId.get(layer.id)
        if (!item?.on) return { ...layer, on: false, loading: false }
        return {
          ...layer,
          on: true,
          volume: item.volume,
          frequency: item.frequency,
          loading: true,
          error: undefined,
        }
      }),
    )
    setActiveMixName(mix.name)
    await engine.unlock()
    engine.setMaster(masterRef.current)
    for (const layer of layersRef.current) {
      if (!layer.on) engine.stopLayer(layer.id)
    }
    setRunning(true)
    setPaused(false)
    setTab('mixer')
    setStack('root')
    await Promise.all(layersRef.current.filter((layer) => layer.on).map((layer) => startLayer(layer.id)))
    armIfNeeded()
    publishSession(true)
    notify(`${mix.name} is on.`)
  }

  async function commitSave(name: string) {
    const trimmed = name.trim()
    if (!trimmed) return
    const mix: Mix = {
      id: uid(),
      name: trimmed,
      builtin: false,
      updatedAt: Date.now(),
      layers: layersRef.current.map((layer) => ({
        id: layer.id,
        on: layer.on,
        volume: layer.volume,
        frequency: layer.frequency,
      })),
    }
    await saveMix(mix)
    setMixes((prev) => [mix, ...prev.filter((item) => item.id !== mix.id)])
    setActiveMixName(mix.name)
    setSheet(null)
    notify(`Saved ${mix.name}.`)
  }

  async function commitRename(id: string, name: string) {
    const trimmed = name.trim()
    const existing = mixesRef.current.find((mix) => mix.id === id)
    if (!existing || !trimmed) return
    const next = { ...existing, name: trimmed, updatedAt: Date.now() }
    await saveMix(next)
    setMixes((prev) => prev.map((mix) => (mix.id === id ? next : mix)))
    if (activeRef.current === existing.name) setActiveMixName(trimmed)
    setSheet(null)
  }

  async function commitDeleteMix(id: string) {
    const existing = mixesRef.current.find((mix) => mix.id === id)
    await deleteMix(id)
    setMixes((prev) => prev.filter((mix) => mix.id !== id))
    if (existing && activeRef.current === existing.name) setActiveMixName(null)
    setSheet(null)
  }

  async function removeCustom(id: string) {
    engine.stopLayer(id)
    await deleteSound(id)
    replaceLayers(layersRef.current.filter((layer) => layer.id !== id))
    setSheet(null)
  }

  async function wipe(target: 'mixes' | 'sounds' | 'keys') {
    if (target === 'mixes') {
      await clearMixes()
      setMixes([])
      setActiveMixName(null)
    } else if (target === 'sounds') {
      for (const layer of layersRef.current) {
        if (!layer.builtin) engine.stopLayer(layer.id)
      }
      await clearSounds()
      replaceLayers(layersRef.current.filter((layer) => layer.builtin))
    } else {
      await setSecret('eleven', null)
      await setSecret('youtube', null)
      setHasElevenKey(false)
      setHasYouTubeKey(false)
    }
    setSheet(null)
  }

  async function saveElevenKey(value: string) {
    const trimmed = value.trim()
    if (!trimmed) return
    await setSecret('eleven', trimmed)
    setHasElevenKey(true)
  }

  async function saveYouTubeKey(value: string) {
    const trimmed = value.trim()
    if (!trimmed) return
    await setSecret('youtube', trimmed)
    setHasYouTubeKey(true)
  }

  function updateDraft(patch: Partial<CreateDraft>) {
    const prev = draftRef.current
    const next = { ...prev, ...patch }
    if (patch.kind && !prev.durationTouched) next.duration = patch.kind === 'loop' ? 22 : 4
    draftRef.current = next
    setDraft(next)
  }

  async function generate() {
    const current = draftRef.current
    const prompt = current.prompt.trim()
    if (!prompt) {
      updateDraft({ phase: 'error', error: 'Describe the sound you want.' })
      return
    }
    const key = await getSecret('eleven')
    if (!key) {
      updateDraft({
        phase: 'error',
        error: 'Add your ElevenLabs API key in Settings first.',
      })
      return
    }
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    engine.stopPreview()
    updateDraft({ phase: 'loading', error: '', previewing: false, blob: null })
    try {
      await engine.unlock()
      const blob = await requestSound(
        key,
        {
          text: prompt,
          kind: current.kind,
          durationSeconds: current.duration,
          promptInfluence: current.influence,
        },
        controller.signal,
      )
      const buffer = await engine.decodeBlob(blob)
      const gain = gainForBuffer(buffer, current.kind)
      const name = current.name.trim() || prompt.slice(0, 32)
      updateDraft({ phase: 'ready', blob, gain, name, error: '' })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      const message = error instanceof Error ? error.message : 'Something went wrong. Try again.'
      updateDraft({ phase: 'error', error: message })
    }
  }

  async function previewDraft() {
    const current = draftRef.current
    if (!current.blob) return
    if (current.previewing) {
      engine.stopPreview()
      updateDraft({ previewing: false })
      return
    }
    await engine.unlock()
    engine.setMaster(masterRef.current)
    if (current.kind === 'loop') {
      await engine.playLayer({
        id: '__preview',
        kind: 'loop',
        profile: 'custom',
        volume: 0.8,
        frequency: 0.35,
        assets: [
          {
            key: `preview-${uid()}`,
            gain: current.gain,
            load: () => current.blob!.arrayBuffer(),
          },
        ],
      })
    } else {
      await engine.previewShot(current.blob, current.gain)
    }
    updateDraft({ previewing: true })
  }

  async function saveCreated() {
    const current = draftRef.current
    const name = current.name.trim()
    if (!current.blob || !name) {
      updateDraft({ error: 'Name the sound before saving it.', phase: 'ready' })
      return
    }
    const sound: StoredSound = {
      id: uid(),
      name,
      kind: current.kind,
      prompt: current.prompt.trim(),
      gain: current.gain,
      createdAt: Date.now(),
      blob: current.blob,
    }
    await saveSound(sound)
    engine.stopPreview()
    const layer = { ...fromSound(sound), on: true, loading: true }
    replaceLayers([...layersRef.current, layer])
    await engine.unlock()
    engine.setMaster(masterRef.current)
    setRunning(true)
    setPaused(false)
    await startLayer(layer.id)
    setTab('mixer')
    setStack('root')
    setDraft({ ...EMPTY_DRAFT, prompt: current.prompt, kind: current.kind })
    notify(`${name} is in the mixer.`)
    publishSession(true)
  }

  function openCreate() {
    setNotice(null)
    setStack('create')
  }

  function selectTab(next: Tab) {
    setNotice(null)
    setTab(next)
  }

  function closeCreate() {
    abortRef.current?.abort()
    engine.stopPreview()
    setDraft((prev) => ({ ...prev, previewing: false, phase: prev.phase === 'loading' ? 'idle' : prev.phase }))
    setStack('root')
  }

  async function remember(video: Omit<RecentVideo, 'addedAt'>) {
    const next: RecentVideo = { ...video, addedAt: Date.now() }
    await saveRecent(next)
    setRecents((prev) => [next, ...prev.filter((item) => item.videoId !== next.videoId)].slice(0, 8))
  }

  async function dismissBanner() {
    setBannerDismissed(true)
    const ui = (await readKv<UiState>('ui')) ?? { bannerDismissed: true, videoVolume }
    await writeKv('ui', { ...ui, bannerDismissed: true })
  }

  async function setVideoVolume(volume: number) {
    setVideoVolumeState(volume)
    const ui = (await readKv<UiState>('ui')) ?? { bannerDismissed, videoVolume: volume }
    await writeKv('ui', { ...ui, videoVolume: volume })
  }

  const playRef = useRef(play)
  const pauseRef = useRef(pause)
  const finishRef = useRef(finishTimer)
  playRef.current = play
  pauseRef.current = pause
  finishRef.current = finishTimer

  useEffect(() => {
    engine.onSessionPlay = () => {
      void playRef.current()
    }
    engine.onSessionPause = () => pauseRef.current()
    engine.onTimerDone = () => finishRef.current()
    engine.onTimerFade = () => setFading(true)
  }, [])

  useEffect(() => {
    const onOnline = () => setOffline(false)
    const onOffline = () => setOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  useEffect(() => {
    if (!timerActive) return
    const id = window.setInterval(() => {
      if (!endsAt.current) return
      const left = endsAt.current - Date.now()
      if (left <= 0) return
      setTimerRemaining(left)
      setFading(left <= 12000)
    }, 250)
    return () => window.clearInterval(id)
  }, [timerActive])

  useEffect(() => {
    let cancel = false
    ;(async () => {
      const durable = await storageAvailable()
      if (!durable && !cancel) {
        setStorageWarning('This browser is not keeping saves. Mixes and keys need storage that is not blocked.')
      }
      const [sounds, savedMixes, savedRecents, session, secrets, ui] = await Promise.all([
        listSounds(),
        listMixes(),
        listRecents(),
        readKv<SessionState>('session'),
        readKv<{ eleven?: string; youtube?: string }>('secrets'),
        readKv<UiState>('ui'),
      ])
      if (cancel) return
      const custom = sounds
        .sort((a, b) => a.createdAt - b.createdAt)
        .map(fromSound)
      let next = [...CATALOG.map(fresh), ...custom]
      if (session) {
        const byId = new Map(session.layers.map((layer) => [layer.id, layer]))
        next = next.map((layer) => {
          const saved = byId.get(layer.id)
          if (!saved) return layer
          return { ...layer, on: saved.on, volume: saved.volume, frequency: saved.frequency }
        })
        setMasterState(session.master)
        masterRef.current = session.master
        const choice = session.timer as TimerChoice
        if ([0, 15, 30, 60, 90].includes(choice)) {
          setTimerState(choice)
          timerRef.current = choice
          if (choice) {
            remainingRef.current = choice * 60 * 1000
            setTimerRemaining(remainingRef.current)
          }
        }
        setActiveMixName(session.activeMixName)
      }
      replaceLayers(next)
      setMixes(savedMixes.sort((a, b) => b.updatedAt - a.updatedAt))
      setRecents(savedRecents.sort((a, b) => b.addedAt - a.addedAt).slice(0, 8))
      setHasElevenKey(Boolean(secrets?.eleven))
      setHasYouTubeKey(Boolean(secrets?.youtube))
      if (ui?.bannerDismissed) setBannerDismissed(true)
      if (typeof ui?.videoVolume === 'number') setVideoVolumeState(ui.videoVolume)
      setReady(true)
    })()
    return () => {
      cancel = true
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    const handle = window.setTimeout(() => {
      const session: SessionState = {
        master: masterRef.current,
        timer: timerRef.current,
        activeMixName: activeRef.current,
        layers: layersRef.current.map((layer) => ({
          id: layer.id,
          on: layer.on,
          volume: layer.volume,
          frequency: layer.frequency,
        })),
      }
      void writeKv('session', session)
    }, 250)
    return () => window.clearTimeout(handle)
  }, [ready, layers, master, timer, activeMixName])

  const anyOn = layers.some((layer) => layer.on)

  return {
    ready,
    storageWarning,
    layers,
    master,
    timer,
    timerRemaining,
    timerActive,
    fading,
    running,
    paused,
    activeMixName,
    mixes,
    recents,
    hasElevenKey,
    hasYouTubeKey,
    tab,
    setTab: selectTab,
    stack,
    draft,
    sheet,
    setSheet,
    bannerDismissed,
    videoVolume,
    notice,
    offline,
    names,
    anyOn,
    presets: PRESETS,
    play,
    pause,
    toggle,
    setVolume,
    setFrequency,
    setMaster,
    chooseTimer,
    allOn,
    allOff,
    loadMix,
    commitSave,
    commitRename,
    commitDeleteMix,
    removeCustom,
    wipe,
    saveElevenKey,
    saveYouTubeKey,
    updateDraft,
    generate,
    previewDraft,
    saveCreated,
    openCreate,
    closeCreate,
    remember,
    dismissBanner,
    setVideoVolume,
  }
}
