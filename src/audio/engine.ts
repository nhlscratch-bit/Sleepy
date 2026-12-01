import { frequencyToMeanInterval, type LayerDef } from './catalog';

/**
 * Sleepy's audio engine.
 *
 * Graph:
 *   layer sources → layerGain → analyser ─┐
 *   preview ──────────────────────────────┤
 *                                         ▼
 *                    master (user volume) → balance (mix vs video)
 *                    → fade (sleep timer / pause) → limiter → output
 *
 * Loops are AudioBufferSourceNodes with `loop = true` over a buffer whose seam has
 * been pre-crossfaded, so they repeat without a gap or click. One-shots are
 * scheduled on a jittered timer with random variant, level, pan and a hair of pitch.
 */

export interface LayerParams {
  on: boolean;
  volume: number; // 0..1
  frequency: number; // 0..1, one-shots only
}

type OutputMode = 'direct' | 'element';

interface LayerRuntime {
  def: LayerDef;
  params: LayerParams;
  gain: GainNode;
  analyser: AnalyserNode;
  levelBuf: Float32Array;
  /** Loop source currently sounding. */
  loopSource?: AudioBufferSourceNode;
  loopGain?: GainNode;
  /** One-shot scheduler handle. */
  timer?: number;
  lastVariant?: number;
  /** Bumped every time the layer is switched on/off to cancel stale async work. */
  epoch: number;
  loading: boolean;
}

const FADE_IN = 1.4;
const FADE_OUT = 0.7;

function dbToGain(db: number) {
  return Math.pow(10, db / 20);
}

/** Volume sliders feel linear when mapped through a gentle power curve. */
export function sliderToGain(v: number) {
  return Math.pow(Math.min(1, Math.max(0, v)), 1.8);
}

function rms(buffer: AudioBuffer): number {
  let sum = 0;
  let n = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    // Sample every 4th frame; plenty for loudness estimation.
    for (let i = 0; i < d.length; i += 4) {
      sum += d[i] * d[i];
      n++;
    }
  }
  return Math.sqrt(sum / Math.max(1, n));
}

function peak(buffer: AudioBuffer): number {
  let p = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > p) p = a;
    }
  }
  return p;
}

/**
 * Build a loop-ready copy of `src`: the tail is equal-power crossfaded into the
 * head so the wrap point is continuous. Output is `xf` samples shorter.
 */
function makeSeamless(ctx: BaseAudioContext, src: AudioBuffer): AudioBuffer {
  const len = src.length;
  const xf = Math.min(Math.floor(src.sampleRate * 1.5), Math.floor(len * 0.12));
  if (xf < 64) return src;
  const outLen = len - xf;
  const out = ctx.createBuffer(src.numberOfChannels, outLen, src.sampleRate);
  for (let c = 0; c < src.numberOfChannels; c++) {
    const a = src.getChannelData(c);
    const o = out.getChannelData(c);
    // Body: src[xf .. len-xf)
    o.set(a.subarray(xf, len - xf), 0);
    // Seam: last xf samples blend src tail (fading out) with src head (fading in).
    const base = outLen - xf;
    for (let k = 0; k < xf; k++) {
      const t = k / xf;
      const fadeIn = Math.sin((t * Math.PI) / 2);
      const fadeOut = Math.cos((t * Math.PI) / 2);
      o[base + k] = a[len - xf + k] * fadeOut + a[k] * fadeIn;
    }
  }
  return out;
}

type Listener = () => void;

class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private balance!: GainNode;
  private fade!: GainNode;
  private limiter!: DynamicsCompressorNode;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private outEl: HTMLAudioElement | null = null;
  private outputMode: OutputMode = 'direct';

  private layers = new Map<string, LayerRuntime>();
  private raw = new Map<string, Promise<AudioBuffer>>();
  private looped = new Map<string, Promise<AudioBuffer>>();
  private autoGain = new Map<string, number>();

  private previewSrc: AudioBufferSourceNode | null = null;
  private previewGain: GainNode | null = null;

  private _playing = false;
  private listeners = new Set<Listener>();
  private loadingIds = new Set<string>();

  get playing() {
    return this._playing;
  }

  get loading(): ReadonlySet<string> {
    return this.loadingIds;
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  /** Create the context lazily; must first be called from a user gesture on iOS. */
  ensure(): AudioContext {
    if (this.ctx) return this.ctx;
    // iOS 16.4+: play through the silent switch, like a media app.
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) {
      try {
        nav.audioSession.type = 'playback';
      } catch {
        /* older Safari */
      }
    }
    const ctx = new AudioContext({ latencyHint: 'playback' });
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.balance = ctx.createGain();
    this.fade = ctx.createGain();
    this.fade.gain.value = 0;
    this.limiter = ctx.createDynamicsCompressor();
    // A soft safety limiter so stacked layers never clip.
    this.limiter.threshold.value = -6;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.25;
    this.master.connect(this.balance).connect(this.fade).connect(this.limiter);
    this.connectOutput();

    ctx.addEventListener('statechange', () => {
      // iOS may interrupt the context (a call, Siri). Reflect it honestly.
      if (ctx.state !== 'running' && this._playing && document.visibilityState === 'visible') {
        ctx.resume().catch(() => {});
      }
    });
    return ctx;
  }

  /** On iOS, routing through an <audio> element lets audio continue behind the lock screen. */
  setOutputMode(mode: OutputMode) {
    if (mode === this.outputMode) return;
    this.outputMode = mode;
    if (this.ctx) {
      this.limiter.disconnect();
      this.connectOutput();
      if (this._playing) this.startOutputElement();
    }
  }

  private connectOutput() {
    const ctx = this.ctx!;
    if (this.outputMode === 'element' && 'createMediaStreamDestination' in ctx) {
      if (!this.streamDest) this.streamDest = ctx.createMediaStreamDestination();
      this.limiter.connect(this.streamDest);
      if (!this.outEl) {
        this.outEl = new Audio();
        this.outEl.setAttribute('playsinline', '');
        this.outEl.srcObject = this.streamDest.stream;
      }
    } else {
      this.limiter.connect(ctx.destination);
      this.outEl?.pause();
    }
  }

  private startOutputElement() {
    if (this.outputMode !== 'element' || !this.outEl) return;
    this.outEl.play().catch(() => {
      // The element route was refused: fall back so the user still hears the mix.
      this.outputMode = 'direct';
      this.limiter.disconnect();
      this.connectOutput();
    });
  }

  // ---------- Buffers ----------

  private loadRaw(url: string): Promise<AudioBuffer> {
    let p = this.raw.get(url);
    if (!p) {
      const ctx = this.ensure();
      p = fetch(url)
        .then((r) => {
          if (!r.ok) throw new Error(`Couldn't load sound (${r.status})`);
          return r.arrayBuffer();
        })
        .then((ab) => ctx.decodeAudioData(ab));
      p.catch(() => this.raw.delete(url));
      this.raw.set(url, p);
    }
    return p;
  }

  private loadLoop(url: string): Promise<AudioBuffer> {
    let p = this.looped.get(url);
    if (!p) {
      p = this.loadRaw(url).then((b) => makeSeamless(this.ctx!, b));
      p.catch(() => this.looped.delete(url));
      this.looped.set(url, p);
    }
    return p;
  }

  /** Level for a file: catalog trim, or (custom sounds) an RMS-based normalisation. */
  private fileGain(def: LayerDef, index: number, buffer: AudioBuffer): number {
    const f = def.files[index];
    if (!def.custom && Number.isFinite(f.gainDb)) return dbToGain(f.gainDb);
    const cached = this.autoGain.get(f.url);
    if (cached !== undefined) return cached;
    const target = def.kind === 'loop' ? dbToGain(-24) : dbToGain(-27);
    const r = Math.max(1e-5, rms(buffer));
    const p = Math.max(1e-5, peak(buffer));
    const g = Math.min(target / r, dbToGain(-1) / p, dbToGain(30));
    this.autoGain.set(f.url, g);
    return g;
  }

  preload(defs: LayerDef[]) {
    for (const d of defs) {
      for (const f of d.files) {
        (d.kind === 'loop' ? this.loadLoop(f.url) : this.loadRaw(f.url)).catch(() => {});
      }
    }
  }

  // ---------- Layers ----------

  private runtime(def: LayerDef): LayerRuntime {
    let rt = this.layers.get(def.id);
    if (!rt) {
      const ctx = this.ensure();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.6;
      gain.connect(analyser);
      analyser.connect(this.master);
      rt = {
        def,
        params: { on: false, volume: def.defaultVolume, frequency: def.defaultFrequency ?? 0.3 },
        gain,
        analyser,
        levelBuf: new Float32Array(analyser.fftSize),
        epoch: 0,
        loading: false,
      };
      this.layers.set(def.id, rt);
    }
    rt.def = def;
    return rt;
  }

  /** Idempotently bring a layer to the given parameters. */
  sync(def: LayerDef, params: LayerParams) {
    if (!this.ctx && !params.on) return;
    const rt = this.runtime(def);
    const prev = rt.params;
    rt.params = { ...params };
    const now = this.ctx!.currentTime;

    // Volume changes glide briefly so slider drags never zipper.
    rt.gain.gain.cancelScheduledValues(now);
    rt.gain.gain.setTargetAtTime(params.on ? sliderToGain(params.volume) : 0, now, params.on !== prev.on ? 0.35 : 0.05);

    if (params.on && !prev.on) this.startLayer(rt);
    else if (!params.on && prev.on) this.stopLayer(rt);
    else if (params.on && def.kind === 'oneshot' && params.frequency !== prev.frequency) {
      // Re-plan the next visit at the new rate.
      this.scheduleNext(rt, false);
    }
  }

  private setLoading(id: string, on: boolean) {
    if (on) this.loadingIds.add(id);
    else this.loadingIds.delete(id);
    this.emit();
  }

  private async startLayer(rt: LayerRuntime) {
    const epoch = ++rt.epoch;
    const { def } = rt;
    if (def.kind === 'loop') {
      this.setLoading(def.id, true);
      try {
        const buffer = await this.loadLoop(def.files[0].url);
        if (epoch !== rt.epoch || !rt.params.on) return;
        const ctx = this.ctx!;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const g = ctx.createGain();
        const target = this.fileGain(def, 0, buffer);
        g.gain.setValueAtTime(0, ctx.currentTime);
        g.gain.linearRampToValueAtTime(target, ctx.currentTime + FADE_IN);
        src.connect(g).connect(rt.gain);
        // Start at a random point so two sessions never sound identical.
        src.start(ctx.currentTime, Math.random() * buffer.duration);
        rt.loopSource = src;
        rt.loopGain = g;
      } catch (e) {
        console.error(e);
        this.onError?.(def, e);
      } finally {
        this.setLoading(def.id, false);
      }
    } else {
      // Warm the buffers, then plan the first visit soon so the layer is audibly "on".
      def.files.forEach((f) => this.loadRaw(f.url).catch(() => {}));
      this.scheduleNext(rt, true);
    }
  }

  private stopLayer(rt: LayerRuntime) {
    rt.epoch++;
    if (rt.timer) {
      clearTimeout(rt.timer);
      rt.timer = undefined;
    }
    const src = rt.loopSource;
    const g = rt.loopGain;
    if (src && g && this.ctx) {
      const t = this.ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + FADE_OUT);
      src.stop(t + FADE_OUT + 0.05);
      src.onended = () => g.disconnect();
    }
    rt.loopSource = undefined;
    rt.loopGain = undefined;
  }

  private scheduleNext(rt: LayerRuntime, first: boolean) {
    if (rt.timer) clearTimeout(rt.timer);
    const mean = frequencyToMeanInterval(rt.params.frequency);
    // First visit arrives sooner; later ones jitter between 0.45x and 1.55x the mean.
    const wait = first ? 1.5 + Math.random() * Math.min(12, mean * 0.4) : mean * (0.45 + Math.random() * 1.1);
    const epoch = rt.epoch;
    rt.timer = window.setTimeout(() => {
      if (epoch !== rt.epoch || !rt.params.on) return;
      if (this._playing && this.ctx?.state === 'running') this.fireOneShot(rt).catch(() => {});
      this.scheduleNext(rt, false);
    }, wait * 1000);
  }

  private async fireOneShot(rt: LayerRuntime) {
    const { def } = rt;
    const n = def.files.length;
    let idx = Math.floor(Math.random() * n);
    if (n > 1 && idx === rt.lastVariant) idx = (idx + 1) % n;
    rt.lastVariant = idx;
    const buffer = await this.loadRaw(def.files[idx].url);
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 0.97 + Math.random() * 0.06;
    const g = ctx.createGain();
    // ±~3.5 dB of natural variation, never louder than the trimmed level.
    g.gain.value = this.fileGain(def, idx, buffer) * (0.67 + Math.random() * 0.33);
    const pan = ctx.createStereoPanner();
    const spread = def.spread ?? 0.7;
    pan.pan.value = (Math.random() * 2 - 1) * spread;
    src.connect(g).connect(pan).connect(rt.gain);
    src.start();
    src.onended = () => {
      src.disconnect();
      g.disconnect();
      pan.disconnect();
    };
  }

  /** Fire a one-shot right now (the "preview" tap on a visitor tile). */
  async audition(def: LayerDef) {
    const rt = this.runtime(def);
    await this.fireOneShot(rt);
  }

  /** RMS level 0..1 of a layer's output, for the living glow. */
  level(id: string): number {
    const rt = this.layers.get(id);
    if (!rt || !this._playing) return 0;
    rt.analyser.getFloatTimeDomainData(rt.levelBuf as Float32Array<ArrayBuffer>);
    let sum = 0;
    const b = rt.levelBuf;
    for (let i = 0; i < b.length; i += 2) sum += b[i] * b[i];
    return Math.sqrt(sum / (b.length / 2));
  }

  remove(id: string) {
    const rt = this.layers.get(id);
    if (!rt) return;
    this.stopLayer(rt);
    rt.gain.disconnect();
    rt.analyser.disconnect();
    this.layers.delete(id);
  }

  // ---------- Transport ----------

  async play() {
    const ctx = this.ensure();
    this._playing = true;
    // Both calls must happen synchronously inside the user's tap on iOS.
    this.startOutputElement();
    const resumed = ctx.state !== 'running' ? ctx.resume() : Promise.resolve();
    await resumed;
    const t = ctx.currentTime;
    this.fade.gain.cancelScheduledValues(t);
    this.fade.gain.setValueAtTime(this.fade.gain.value, t);
    this.fade.gain.linearRampToValueAtTime(1, t + 0.6);
    this.emit();
  }

  async pause() {
    if (!this.ctx) return;
    this._playing = false;
    this.emit();
    const t = this.ctx.currentTime;
    this.fade.gain.cancelScheduledValues(t);
    this.fade.gain.setValueAtTime(this.fade.gain.value, t);
    this.fade.gain.linearRampToValueAtTime(0, t + 0.35);
    await new Promise((r) => setTimeout(r, 400));
    if (!this._playing) {
      this.outEl?.pause();
      await this.ctx.suspend();
    }
  }

  /** Sleep-timer fade: glide the whole mix to silence over `seconds`. */
  fadeOut(seconds: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.fade.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    // An exponential-ish curve sounds evener to the ear than a linear ramp.
    g.setTargetAtTime(0, t, seconds / 4);
  }

  /** Undo an in-progress fade (timer cancelled or extended). */
  restoreLevel() {
    if (!this.ctx || !this._playing) return;
    const t = this.ctx.currentTime;
    const g = this.fade.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(1, t + 1.5);
  }

  setMaster(v: number) {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(sliderToGain(v), this.ctx.currentTime, 0.05);
  }

  /** Mix level under a video (0..1 multiplier). */
  setBalance(v: number) {
    if (!this.ctx) return;
    this.balance.gain.setTargetAtTime(v, this.ctx.currentTime, 0.08);
  }

  // ---------- Preview (Create a sound) ----------

  async decode(data: ArrayBuffer): Promise<AudioBuffer> {
    const ctx = this.ensure();
    return ctx.decodeAudioData(data.slice(0));
  }

  async preview(buffer: AudioBuffer, loop: boolean, onEnd?: () => void) {
    const ctx = this.ensure();
    if (ctx.state !== 'running') await ctx.resume();
    this.stopPreview();
    const src = ctx.createBufferSource();
    src.buffer = loop ? makeSeamless(ctx, buffer) : buffer;
    src.loop = loop;
    const g = ctx.createGain();
    const r = Math.max(1e-5, rms(buffer));
    g.gain.value = Math.min(dbToGain(-24) / r, dbToGain(-1) / Math.max(1e-5, peak(buffer)), dbToGain(30));
    // Preview bypasses the pause fade so it is audible even when the mix is stopped.
    src.connect(g).connect(this.limiter);
    src.start();
    src.onended = () => {
      if (this.previewSrc === src) {
        this.previewSrc = null;
        onEnd?.();
      }
    };
    this.previewSrc = src;
    this.previewGain = g;
    this.startOutputElement();
  }

  stopPreview() {
    if (this.previewSrc) {
      const s = this.previewSrc;
      this.previewSrc = null;
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
      this.previewGain?.disconnect();
    }
  }

  onError?: (def: LayerDef, err: unknown) => void;
}

export const engine = new AudioEngine();

export function isIOS(): boolean {
  return (
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}
