import { useMemo } from 'react';
import { create } from 'zustand';
import { BUILT_IN_LAYERS, CUSTOM_HUES, type LayerDef } from '../audio/catalog';
import { engine, isIOS } from '../audio/engine';
import { PRESETS, type Preset } from '../audio/presets';
import { requestPersistentStorage } from '../lib/backup';
import { store as db, uid, type CustomSound, type MixLayerState, type SavedMix, type Settings } from '../lib/db';

export type Tab = 'mixer' | 'mixes' | 'create' | 'watch';

export const TIMER_OPTIONS = [15, 30, 60, 90] as const;
/** The last stretch of a sleep timer fades out. */
export const TIMER_FADE_SECONDS = 120;

interface TimerState {
  minutes: number;
  endsAt: number;
  fading: boolean;
}

interface State {
  ready: boolean;
  tab: Tab;
  playing: boolean;
  master: number;
  layers: Record<string, MixLayerState>;
  customDefs: LayerDef[];
  customMeta: Record<string, CustomSound>;
  mixes: SavedMix[];
  /** Name and source of the mix last loaded/saved; `dirty` once edited. */
  current: { id: string | null; name: string | null; dirty: boolean };
  timer: TimerState | null;
  settings: Settings;
  /** Video-vs-mix balance, 0 = all mix, 1 = all video. */
  balance: number;
  videoPlaying: boolean;
  settingsOpen: boolean;
  /** The sound just created, so its tile can arrive with a short entrance. */
  freshId: string | null;

  init(): Promise<void>;
  setTab(t: Tab): void;
  setSettingsOpen(o: boolean): void;
  allDefs(): LayerDef[];
  toggleLayer(id: string): void;
  setVolume(id: string, v: number): void;
  setFrequency(id: string, f: number): void;
  setMaster(v: number): void;
  allOn(): void;
  allOff(): void;
  play(): Promise<void>;
  pause(): Promise<void>;
  togglePlay(): Promise<void>;
  setTimer(minutes: number | null): void;
  tickTimer(): void;
  applyPreset(p: Preset): void;
  applyMix(m: SavedMix): void;
  saveMix(name: string): Promise<SavedMix>;
  overwriteMix(id: string): Promise<void>;
  renameMix(id: string, name: string): Promise<void>;
  deleteMix(id: string): Promise<void>;
  addCustomSound(s: Omit<CustomSound, 'id' | 'hue' | 'createdAt'>): Promise<CustomSound>;
  renameCustomSound(id: string, name: string): Promise<void>;
  deleteCustomSound(id: string): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  setBalance(b: number): void;
  setVideoPlaying(p: boolean): void;
}

const defaultLayer = (d: LayerDef): MixLayerState => ({
  on: false,
  volume: d.defaultVolume,
  frequency: d.defaultFrequency ?? 0.3,
});

function customToDef(s: CustomSound, url: string): LayerDef {
  return {
    id: s.id,
    name: s.name,
    kind: s.kind,
    hue: s.hue,
    icon: 'sparkle',
    files: [{ url, gainDb: NaN }],
    defaultVolume: 0.6,
    defaultFrequency: 0.3,
    spread: 0.7,
    custom: true,
  };
}

/** Mix-under-video gain: full mix until the balance passes the middle, then easing down to ~12%. */
export function mixGainForBalance(b: number, videoPlaying: boolean) {
  if (!videoPlaying) return 1;
  return b <= 0.5 ? 1 : 1 - (b - 0.5) * 2 * 0.88;
}
export function videoVolumeForBalance(b: number) {
  return Math.round((b >= 0.5 ? 1 : b * 2) * 100);
}

let persistTimer: number | undefined;

export const useApp = create<State>((set, get) => ({
  ready: false,
  tab: 'mixer',
  playing: false,
  master: 0.8,
  layers: Object.fromEntries(BUILT_IN_LAYERS.map((d) => [d.id, defaultLayer(d)])),
  customDefs: [],
  customMeta: {},
  mixes: [],
  current: { id: null, name: null, dirty: false },
  timer: null,
  settings: {},
  balance: 0.7,
  videoPlaying: false,
  settingsOpen: false,
  freshId: null,

  async init() {
    requestPersistentStorage();
    try {
      const [mixes, sounds, settings, saved, balance] = await Promise.all([
        db.listMixes(),
        db.listSounds(),
        db.get<Settings>('settings'),
        db.get<{ layers: Record<string, MixLayerState>; master: number; current: State['current'] }>('session'),
        db.get<number>('balance'),
      ]);
      const customDefs = sounds.map((s) => customToDef(s, URL.createObjectURL(s.blob)));
      const layers = { ...get().layers };
      for (const d of customDefs) layers[d.id] = defaultLayer(d);
      if (saved) {
        for (const [id, l] of Object.entries(saved.layers)) if (layers[id]) layers[id] = { ...l };
      }
      const s = settings ?? {};
      if (s.lockScreenMode === undefined) s.lockScreenMode = isIOS();
      engine.setOutputMode(s.lockScreenMode ? 'element' : 'direct');
      set({
        ready: true,
        mixes,
        customDefs,
        customMeta: Object.fromEntries(sounds.map((x) => [x.id, x])),
        layers,
        master: saved?.master ?? get().master,
        current: saved?.current ?? get().current,
        settings: s,
        balance: balance ?? get().balance,
      });
    } catch (e) {
      console.error('Storage unavailable', e);
      set({ ready: true });
    }
  },

  setTab: (tab) => set({ tab }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  allDefs: () => [...BUILT_IN_LAYERS, ...get().customDefs],

  toggleLayer(id) {
    const l = get().layers[id];
    if (!l) return;
    const on = !l.on;
    set((s) => ({ layers: { ...s.layers, [id]: { ...l, on } }, current: { ...s.current, dirty: true } }));
    if (on && !get().playing) get().play();
    if (!on && !Object.values(get().layers).some((x) => x.on)) get().pause();
  },
  setVolume(id, volume) {
    set((s) => ({ layers: { ...s.layers, [id]: { ...s.layers[id], volume } }, current: { ...s.current, dirty: true } }));
  },
  setFrequency(id, frequency) {
    set((s) => ({
      layers: { ...s.layers, [id]: { ...s.layers[id], frequency } },
      current: { ...s.current, dirty: true },
    }));
  },
  setMaster(master) {
    set({ master });
    engine.setMaster(master);
  },
  allOn() {
    set((s) => ({
      layers: Object.fromEntries(Object.entries(s.layers).map(([k, v]) => [k, { ...v, on: true }])),
      current: { ...s.current, dirty: true },
    }));
    if (!get().playing) get().play();
  },
  allOff() {
    set((s) => ({
      layers: Object.fromEntries(Object.entries(s.layers).map(([k, v]) => [k, { ...v, on: false }])),
      current: { ...s.current, dirty: true },
    }));
    get().pause();
  },

  async play() {
    // Starting with nothing selected? Bring back the first preset rather than silence.
    if (!Object.values(get().layers).some((l) => l.on)) {
      get().applyPreset(PRESETS[0]);
    }
    set({ playing: true });
    const started = engine.play(); // synchronous up to its first await: keeps the iOS gesture
    engine.setMaster(get().master);
    engine.setBalance(mixGainForBalance(get().balance, get().videoPlaying));
    await started;
    syncEngine();
  },
  async pause() {
    set({ playing: false });
    if (get().timer) set({ timer: null });
    await engine.pause();
  },
  async togglePlay() {
    if (get().playing) await get().pause();
    else await get().play();
  },

  setTimer(minutes) {
    const wasFading = get().timer?.fading;
    if (minutes === null) {
      set({ timer: null });
    } else {
      set({ timer: { minutes, endsAt: Date.now() + minutes * 60_000, fading: false } });
      if (!get().playing) get().play();
    }
    if (wasFading) engine.restoreLevel();
  },
  tickTimer() {
    const t = get().timer;
    if (!t) return;
    const left = (t.endsAt - Date.now()) / 1000;
    if (left <= 0) {
      set({ timer: null });
      get().pause();
      timerEndListeners.forEach((f) => f());
    } else if (left <= TIMER_FADE_SECONDS && !t.fading) {
      set({ timer: { ...t, fading: true } });
      engine.fadeOut(left);
      timerFadeListeners.forEach((f) => f(left));
    }
  },

  applyPreset(p) {
    const layers: Record<string, MixLayerState> = {};
    for (const d of get().allDefs()) {
      const over = p.layers[d.id];
      layers[d.id] = over ? { ...defaultLayer(d), ...over, on: true } : { ...get().layers[d.id], on: false };
    }
    set({ layers, current: { id: p.id, name: p.name, dirty: false } });
  },
  applyMix(m) {
    const layers: Record<string, MixLayerState> = {};
    for (const d of get().allDefs()) {
      const l = m.layers[d.id];
      layers[d.id] = l ? { ...l } : { ...get().layers[d.id], on: false };
    }
    set({ layers, current: { id: m.id, name: m.name, dirty: false } });
    get().setMaster(m.master);
  },
  async saveMix(name) {
    const now = Date.now();
    const m: SavedMix = {
      id: uid(),
      name: name.trim() || 'Untitled mix',
      layers: structuredClone(get().layers),
      master: get().master,
      createdAt: now,
      updatedAt: now,
    };
    await db.putMix(m);
    set((s) => ({ mixes: [m, ...s.mixes], current: { id: m.id, name: m.name, dirty: false } }));
    return m;
  },
  async overwriteMix(id) {
    const old = get().mixes.find((m) => m.id === id);
    if (!old) return;
    const m: SavedMix = { ...old, layers: structuredClone(get().layers), master: get().master, updatedAt: Date.now() };
    await db.putMix(m);
    set((s) => ({
      mixes: [m, ...s.mixes.filter((x) => x.id !== id)],
      current: { id: m.id, name: m.name, dirty: false },
    }));
  },
  async renameMix(id, name) {
    const old = get().mixes.find((m) => m.id === id);
    if (!old) return;
    const m = { ...old, name: name.trim() || old.name, updatedAt: Date.now() };
    await db.putMix(m);
    set((s) => ({
      mixes: s.mixes.map((x) => (x.id === id ? m : x)),
      current: s.current.id === id ? { ...s.current, name: m.name } : s.current,
    }));
  },
  async deleteMix(id) {
    await db.deleteMix(id);
    set((s) => ({
      mixes: s.mixes.filter((x) => x.id !== id),
      current: s.current.id === id ? { id: null, name: null, dirty: false } : s.current,
    }));
  },

  async addCustomSound(input) {
    const used = get().customDefs.length;
    const s: CustomSound = { ...input, id: `custom:${uid()}`, hue: CUSTOM_HUES[used % CUSTOM_HUES.length], createdAt: Date.now() };
    await db.putSound(s);
    const def = customToDef(s, URL.createObjectURL(s.blob));
    set((st) => ({
      customDefs: [...st.customDefs, def],
      customMeta: { ...st.customMeta, [s.id]: s },
      layers: { ...st.layers, [s.id]: defaultLayer(def) },
      freshId: s.id,
    }));
    return s;
  },
  async renameCustomSound(id, name) {
    const meta = get().customMeta[id];
    if (!meta) return;
    const s = { ...meta, name: name.trim() || meta.name };
    await db.putSound(s);
    set((st) => ({
      customMeta: { ...st.customMeta, [id]: s },
      customDefs: st.customDefs.map((d) => (d.id === id ? { ...d, name: s.name } : d)),
    }));
  },
  async deleteCustomSound(id) {
    await db.deleteSound(id);
    engine.remove(id);
    const def = get().customDefs.find((d) => d.id === id);
    if (def) URL.revokeObjectURL(def.files[0].url);
    set((st) => {
      const layers = { ...st.layers };
      delete layers[id];
      const customMeta = { ...st.customMeta };
      delete customMeta[id];
      return { layers, customMeta, customDefs: st.customDefs.filter((d) => d.id !== id) };
    });
  },

  async updateSettings(patch) {
    const settings = { ...get().settings, ...patch };
    for (const k of Object.keys(settings) as (keyof Settings)[]) {
      if (settings[k] === '' || settings[k] === undefined) delete settings[k];
    }
    await db.set('settings', settings);
    set({ settings });
    if ('lockScreenMode' in patch) engine.setOutputMode(settings.lockScreenMode ? 'element' : 'direct');
  },

  setBalance(balance) {
    set({ balance });
    engine.setBalance(mixGainForBalance(balance, get().videoPlaying));
    db.set('balance', balance).catch(() => {});
  },
  setVideoPlaying(videoPlaying) {
    set({ videoPlaying });
    engine.setBalance(mixGainForBalance(get().balance, videoPlaying));
  },
}));

const timerEndListeners = new Set<() => void>();
const timerFadeListeners = new Set<(seconds: number) => void>();
export function onTimerEnd(f: () => void) {
  timerEndListeners.add(f);
  return () => timerEndListeners.delete(f);
}
export function onTimerFade(f: (seconds: number) => void) {
  timerFadeListeners.add(f);
  return () => timerFadeListeners.delete(f);
}

/** Push every layer's state into the engine (idempotent). */
export function syncEngine() {
  const s = useApp.getState();
  if (!engine.ctx && !s.playing) return;
  for (const d of s.allDefs()) {
    const l = s.layers[d.id];
    if (l) engine.sync(d, { ...l, on: l.on && s.playing });
  }
}

useApp.subscribe((s, prev) => {
  if (s.layers !== prev.layers || s.playing !== prev.playing || s.customDefs !== prev.customDefs) syncEngine();
  if (s.layers !== prev.layers || s.master !== prev.master || s.current !== prev.current) {
    clearTimeout(persistTimer);
    persistTimer = window.setTimeout(() => {
      db.set('session', { layers: s.layers, master: s.master, current: s.current }).catch(() => {});
    }, 400);
  }
});

/** Built-in plus custom layer definitions, referentially stable between renders. */
export function useDefs(): LayerDef[] {
  const custom = useApp((s) => s.customDefs);
  return useMemo(() => [...BUILT_IN_LAYERS, ...custom], [custom]);
}
