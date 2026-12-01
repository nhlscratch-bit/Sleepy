import { meanInterval } from '../lib/gains'
import type { SoundKind } from '../lib/elevenlabs'
import { loopRegion } from './measure'

export type EngineAsset = {
  key: string
  gain: number
  load: () => Promise<ArrayBuffer>
}

export type EngineLayer = {
  id: string
  kind: SoundKind
  profile: string
  volume: number
  frequency: number
  assets: EngineAsset[]
}

type Loaded = {
  buffer: AudioBuffer
  gain: number
  offset: number
  duration: number
}

type Scheduled = {
  src: AudioBufferSourceNode
  when: number
  nodes: AudioNode[]
}

const HORIZON = 95 * 60

function contextCtor(): typeof AudioContext {
  const legacy = window as Window & { webkitAudioContext?: typeof AudioContext }
  return window.AudioContext ?? legacy.webkitAudioContext!
}

class Voice {
  kind: SoundKind = 'loop'
  profile = 'custom'
  frequency = 0.35
  playing = false
  cursor = 0
  pendingTarget = 0
  private wantGen = 0
  private buffers: Loaded[] | null = null
  private loading: Promise<void> | null = null
  private sources: Scheduled[] = []
  readonly gain: GainNode
  private readonly analyser: AnalyserNode
  private readonly time: Uint8Array<ArrayBuffer>

  constructor(
    readonly id: string,
    private readonly engine: MixerEngine,
  ) {
    const ctx = engine.context
    this.gain = ctx.createGain()
    this.gain.gain.value = 0
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 256
    this.analyser.smoothingTimeConstant = 0.75
    this.time = new Uint8Array(this.analyser.fftSize)
    this.gain.connect(this.analyser)
    this.analyser.connect(engine.input)
  }

  bumpWant(): number {
    this.wantGen += 1
    return this.wantGen
  }

  cancelWant(): void {
    this.wantGen += 1
  }

  stillWanted(gen: number): boolean {
    return gen === this.wantGen
  }

  load(assets: EngineAsset[]): Promise<void> {
    if (this.buffers) return Promise.resolve()
    if (!this.loading) {
      this.loading = (async () => {
        const decoded: Loaded[] = []
        for (const asset of assets) {
          const buffer = await this.engine.decode(asset)
          const region = this.kind === 'loop' ? loopRegion(buffer) : { offset: 0, duration: buffer.duration }
          decoded.push({
            buffer,
            gain: asset.gain,
            offset: region.offset,
            duration: region.duration,
          })
        }
        this.buffers = decoded
      })().catch((error) => {
        this.loading = null
        throw error
      })
    }
    return this.loading
  }

  start(volume: number): void {
    const now = this.engine.context.currentTime
    this.playing = true
    this.cursor = this.kind === 'oneshot' ? now + 0.35 + Math.random() * 1.1 : now + 0.06
    this.gain.gain.cancelScheduledValues(now)
    this.gain.gain.setValueAtTime(this.gain.gain.value, now)
    this.gain.gain.linearRampToValueAtTime(volume, now + 0.22)
  }

  setVolume(volume: number): void {
    const now = this.engine.context.currentTime
    this.gain.gain.cancelScheduledValues(now)
    this.gain.gain.setTargetAtTime(volume, now, 0.04)
  }

  retune(frequency: number): void {
    this.frequency = frequency
    if (!this.playing || this.kind !== 'oneshot') return
    const now = this.engine.context.currentTime
    this.sources = this.sources.filter((item) => {
      if (item.when > now + 0.45) {
        try {
          item.src.stop()
        } catch {
          /* already stopped */
        }
        return false
      }
      return true
    })
    this.cursor = now + 0.45
  }

  stop(): void {
    const was = this.playing
    this.playing = false
    const now = this.engine.context.currentTime
    this.gain.gain.cancelScheduledValues(now)
    this.gain.gain.setValueAtTime(Math.max(0.0001, this.gain.gain.value), now)
    this.gain.gain.linearRampToValueAtTime(0, now + 0.18)
    const doomed = this.sources.slice()
    window.setTimeout(() => {
      if (this.playing) return
      for (const item of doomed) {
        try {
          item.src.stop()
        } catch {
          /* already stopped */
        }
      }
      if (!this.playing) this.sources = []
    }, was ? 200 : 0)
  }

  scheduleUntil(limit: number): void {
    if (!this.playing || !this.buffers?.length) return
    const now = this.engine.context.currentTime
    if (this.cursor < now + 0.05) this.cursor = now + 0.08
    let guard = 0
    while (this.cursor < limit && guard < 80) {
      guard += 1
      if (this.kind === 'loop') this.spawnLoop(this.cursor)
      else this.spawnShot(this.cursor)
    }
  }

  level(): number {
    if (!this.playing) return 0
    this.analyser.getByteTimeDomainData(this.time)
    let sum = 0
    for (let i = 0; i < this.time.length; i += 1) {
      const v = ((this.time[i] ?? 128) - 128) / 128
      sum += v * v
    }
    const rms = Math.sqrt(sum / this.time.length)
    return Math.max(0, Math.min(1, (rms - 0.008) / 0.1))
  }

  private spawnLoop(when: number): void {
    const bed = this.buffers![0]
    const overlap = Math.min(0.18, bed.duration * 0.08)
    const ctx = this.engine.context
    const src = ctx.createBufferSource()
    src.buffer = bed.buffer
    const env = ctx.createGain()
    const end = when + bed.duration
    env.gain.setValueAtTime(0, when)
    env.gain.linearRampToValueAtTime(bed.gain, when + overlap)
    env.gain.setValueAtTime(bed.gain, Math.max(when + overlap, end - overlap))
    env.gain.linearRampToValueAtTime(0, end)
    src.connect(env)
    env.connect(this.gain)
    src.start(when, bed.offset, bed.duration)
    src.stop(end + 0.04)
    this.track(src, when, [env])
    this.cursor = end - overlap
  }

  private spawnShot(when: number): void {
    const choice = this.buffers![Math.floor(Math.random() * this.buffers!.length)]
    const ctx = this.engine.context
    const src = ctx.createBufferSource()
    src.buffer = choice.buffer
    const env = ctx.createGain()
    const pan = ctx.createStereoPanner()
    const amp = choice.gain * (0.84 + Math.random() * 0.16)
    pan.pan.setValueAtTime((Math.random() * 2 - 1) * 0.5, when)
    const dur = choice.buffer.duration
    const attack = Math.min(0.04, dur * 0.08)
    const release = Math.min(0.45, Math.max(0.06, dur * 0.28))
    env.gain.setValueAtTime(0, when)
    env.gain.linearRampToValueAtTime(amp, when + attack)
    env.gain.setValueAtTime(amp, Math.max(when + attack, when + dur - release))
    env.gain.linearRampToValueAtTime(0, when + dur)
    src.connect(env)
    env.connect(pan)
    pan.connect(this.gain)
    src.start(when)
    src.stop(when + dur + 0.04)
    this.track(src, when, [env, pan])
    const mean = meanInterval(this.profile, this.frequency)
    this.cursor = when + Math.max(4, mean * (0.65 + Math.random() * 0.7))
  }

  private track(src: AudioBufferSourceNode, when: number, nodes: AudioNode[]): void {
    const rec: Scheduled = { src, when, nodes }
    this.sources.push(rec)
    src.onended = () => {
      for (const node of nodes) node.disconnect()
      this.sources = this.sources.filter((item) => item !== rec)
    }
  }
}

export class MixerEngine {
  context!: AudioContext
  input!: GainNode
  outputMode: 'element' | 'destination' | 'none' = 'none'
  onTimerDone: (() => void) | null = null
  onTimerFade: (() => void) | null = null
  private master!: GainNode
  private fade!: GainNode
  private compressor!: DynamicsCompressorNode
  private stream!: MediaStreamAudioDestinationNode
  private element: HTMLAudioElement | null = null
  private voices = new Map<string, Voice>()
  private cache = new Map<string, Promise<AudioBuffer>>()
  private built = false
  private masterValue = 0.8
  private wantRunning = false
  private queue = new Set<Voice>()
  private kicking = false
  private until: number | null = null
  private timerArmed = false
  private fallback = 0
  private worklet: AudioWorkletNode | null = null
  private pump = 0
  private bound = false
  private previewSrc: AudioBufferSourceNode | null = null

  async unlock(): Promise<void> {
    if (!this.built) this.build()
    const pending: Promise<unknown>[] = []
    if (this.context.state !== 'running') pending.push(this.context.resume())
    if (this.element && this.element.paused && this.outputMode !== 'destination') {
      pending.push(
        this.element.play().catch(() => {
          this.useDestination()
        }),
      )
    }
    await Promise.all(pending)
    if (this.outputMode === 'none') this.outputMode = 'element'
    this.bindSession()
    void this.attachWorklet()
    this.ensurePump()
  }

  nudge(): void {
    if (!this.built || !this.wantRunning) return
    if (this.context.state === 'suspended') void this.context.resume()
    if (this.element?.paused && this.outputMode === 'element') {
      void this.element.play().catch(() => undefined)
    }
  }

  setMaster(value: number): void {
    this.masterValue = value
    if (!this.built) return
    const now = this.context.currentTime
    this.master.gain.cancelScheduledValues(now)
    this.master.gain.setTargetAtTime(value, now, 0.03)
  }

  async playLayer(layer: EngineLayer): Promise<void> {
    if (!this.built) await this.unlock()
    const voice = this.ensureVoice(layer.id)
    voice.kind = layer.kind
    voice.profile = layer.profile
    voice.frequency = layer.frequency
    const gen = voice.bumpWant()
    await voice.load(layer.assets)
    if (!voice.stillWanted(gen)) return
    if (!voice.playing) voice.start(layer.volume)
    else voice.setVolume(layer.volume)
    this.wantRunning = true
    this.extend(voice)
  }

  stopLayer(id: string): void {
    const voice = this.voices.get(id)
    if (!voice) return
    voice.cancelWant()
    voice.stop()
    this.queue.delete(voice)
    this.wantRunning = [...this.voices.values()].some((item) => item.playing && item.id !== '__preview')
  }

  setLayerVolume(id: string, volume: number): void {
    this.voices.get(id)?.setVolume(volume)
  }

  setLayerFrequency(id: string, frequency: number): void {
    const voice = this.voices.get(id)
    if (!voice) return
    voice.retune(frequency)
    if (voice.playing) this.extend(voice)
  }

  stopAll(): void {
    this.wantRunning = false
    for (const voice of this.voices.values()) {
      if (voice.playing) voice.stop()
    }
    this.queue.clear()
  }

  levels(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const [id, voice] of this.voices) {
      if (id.startsWith('__')) continue
      out[id] = voice.level()
    }
    return out
  }

  armTimer(seconds: number): void {
    if (!this.built) return
    this.disarmTimer(false)
    const now = this.context.currentTime
    const end = now + seconds
    this.until = end
    this.timerArmed = true
    this.fade.gain.cancelScheduledValues(now)
    this.fade.gain.setValueAtTime(1, now)
    if (seconds > 12) this.fade.gain.setValueAtTime(1, end - 12)
    this.fade.gain.linearRampToValueAtTime(0.0001, end)
    this.worklet?.port.postMessage({ type: 'arm', seconds })
    this.fallback = window.setTimeout(() => this.completeTimer(), seconds * 1000 + 300)
    for (const voice of this.voices.values()) {
      if (voice.playing) this.extend(voice)
    }
  }

  disarmTimer(resetGain = true): void {
    this.timerArmed = false
    this.until = null
    if (this.fallback) window.clearTimeout(this.fallback)
    this.fallback = 0
    this.worklet?.port.postMessage({ type: 'cancel' })
    if (resetGain && this.built) {
      const now = this.context.currentTime
      this.fade.gain.cancelScheduledValues(now)
      this.fade.gain.setValueAtTime(this.fade.gain.value, now)
      this.fade.gain.linearRampToValueAtTime(1, now + 0.15)
    }
  }

  setSession(title: string, playing: boolean): void {
    if (!('mediaSession' in navigator)) return
    const base = import.meta.env.BASE_URL
    const origin = location.origin
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title || 'Sleepy',
        artist: 'Sleepy',
        album: 'Wind-down',
        artwork: [
          { src: `${origin}${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${origin}${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
        ],
      })
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'
    } catch {
      /* metadata is optional */
    }
  }

  async decodeBlob(blob: Blob): Promise<AudioBuffer> {
    await this.unlock()
    const raw = await blob.arrayBuffer()
    return this.context.decodeAudioData(raw.slice(0))
  }

  async previewShot(blob: Blob, gain: number): Promise<void> {
    await this.unlock()
    this.stopPreview()
    const buffer = await this.decodeBlob(blob)
    const now = this.context.currentTime + 0.05
    const src = this.context.createBufferSource()
    src.buffer = buffer
    const env = this.context.createGain()
    env.gain.setValueAtTime(gain, now)
    src.connect(env)
    env.connect(this.input)
    src.start(now)
    this.previewSrc = src
    src.onended = () => {
      env.disconnect()
      if (this.previewSrc === src) this.previewSrc = null
    }
  }

  stopPreview(): void {
    this.stopLayer('__preview')
    if (this.previewSrc) {
      try {
        this.previewSrc.stop()
      } catch {
        /* already stopped */
      }
      this.previewSrc = null
    }
  }

  decode(asset: EngineAsset): Promise<AudioBuffer> {
    const cached = this.cache.get(asset.key)
    if (cached) return cached
    const pending = (async () => {
      const raw = await asset.load()
      return this.context.decodeAudioData(raw.slice(0))
    })()
    this.cache.set(asset.key, pending)
    pending.catch(() => this.cache.delete(asset.key))
    return pending
  }

  private build(): void {
    this.context = new (contextCtor())({ latencyHint: 'playback' })
    const session = navigator.audioSession
    if (session) {
      try {
        session.type = 'playback'
      } catch {
        /* older browsers */
      }
    }
    this.master = this.context.createGain()
    this.master.gain.value = this.masterValue
    this.fade = this.context.createGain()
    this.compressor = this.context.createDynamicsCompressor()
    this.compressor.threshold.value = -16
    this.compressor.knee.value = 18
    this.compressor.ratio.value = 3.5
    this.compressor.attack.value = 0.008
    this.compressor.release.value = 0.28
    this.stream = this.context.createMediaStreamDestination()
    this.master.connect(this.fade)
    this.fade.connect(this.compressor)
    this.compressor.connect(this.stream)
    this.input = this.master
    this.element = document.createElement('audio')
    this.element.setAttribute('playsinline', 'true')
    this.element.preload = 'auto'
    this.element.style.cssText =
      'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;bottom:0;left:0'
    document.body.appendChild(this.element)
    this.element.srcObject = this.stream.stream
    this.element.addEventListener('pause', () => this.nudge())
    this.context.onstatechange = () => this.nudge()
    this.built = true
  }

  private useDestination(): void {
    if (this.outputMode === 'destination') return
    this.compressor.connect(this.context.destination)
    this.outputMode = 'destination'
  }

  private ensureVoice(id: string): Voice {
    let voice = this.voices.get(id)
    if (!voice) {
      voice = new Voice(id, this)
      this.voices.set(id, voice)
    }
    return voice
  }

  private extend(voice: Voice): void {
    if (!voice.playing) return
    const now = this.context.currentTime
    const cap = this.until != null ? this.until + 1 : now + HORIZON
    if (voice.cursor >= cap - 0.5) return
    voice.scheduleUntil(Math.min(cap, now + 45))
    voice.pendingTarget = cap
    if (voice.cursor < cap - 0.5) {
      this.queue.add(voice)
      this.kick()
    }
  }

  private kick(): void {
    if (this.kicking) return
    this.kicking = true
    const step = () => {
      const voice = this.queue.values().next().value as Voice | undefined
      if (!voice) {
        this.kicking = false
        return
      }
      if (!voice.playing || voice.cursor >= voice.pendingTarget - 0.5) {
        this.queue.delete(voice)
        window.setTimeout(step, 0)
        return
      }
      voice.scheduleUntil(Math.min(voice.pendingTarget, voice.cursor + 300))
      if (voice.cursor >= voice.pendingTarget - 0.5) this.queue.delete(voice)
      window.setTimeout(step, 16)
    }
    window.setTimeout(step, 0)
  }

  private ensurePump(): void {
    if (this.pump) return
    this.pump = window.setInterval(() => {
      if (!this.wantRunning) return
      for (const voice of this.voices.values()) {
        if (voice.playing) this.extend(voice)
      }
    }, 12000)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.wantRunning) {
        for (const voice of this.voices.values()) {
          if (voice.playing) this.extend(voice)
        }
      }
      this.nudge()
    })
  }

  private async attachWorklet(): Promise<void> {
    if (this.worklet || !this.built) return
    try {
      await this.context.audioWorklet.addModule(`${import.meta.env.BASE_URL}timer-worklet.js`)
      this.worklet = new AudioWorkletNode(this.context, 'sleepy-timer')
      this.worklet.port.onmessage = (event) => {
        if (event.data?.type === 'fade') this.onTimerFade?.()
        if (event.data?.type === 'done') this.completeTimer()
      }
      // Keep the node alive in the graph without passing audio through.
      const mute = this.context.createGain()
      mute.gain.value = 0
      this.worklet.connect(mute)
      mute.connect(this.context.destination)
    } catch {
      this.worklet = null
    }
  }

  private completeTimer(): void {
    if (!this.timerArmed) return
    this.timerArmed = false
    this.until = null
    if (this.fallback) window.clearTimeout(this.fallback)
    this.fallback = 0
    this.stopAll()
    if (this.built) {
      const now = this.context.currentTime
      this.fade.gain.cancelScheduledValues(now)
      this.fade.gain.setValueAtTime(0.0001, now)
      window.setTimeout(() => {
        if (!this.built) return
        const time = this.context.currentTime
        this.fade.gain.cancelScheduledValues(time)
        this.fade.gain.setValueAtTime(1, time)
      }, 260)
    }
    this.onTimerDone?.()
  }

  private bindSession(): void {
    if (this.bound || !('mediaSession' in navigator)) return
    this.bound = true
    const unused = ['seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack'] as const
    for (const action of unused) {
      try {
        navigator.mediaSession.setActionHandler(action, null)
      } catch {
        /* unsupported */
      }
    }
    try {
      navigator.mediaSession.setActionHandler('play', () => this.onSessionPlay?.())
      navigator.mediaSession.setActionHandler('pause', () => this.onSessionPause?.())
      navigator.mediaSession.setActionHandler('stop', () => this.onSessionPause?.())
    } catch {
      /* ignore */
    }
  }

  onSessionPlay: (() => void) | null = null
  onSessionPause: (() => void) | null = null
}

export const engine = new MixerEngine()
