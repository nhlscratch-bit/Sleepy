/**
 * Bundled sound catalog.
 *
 * `gainDb` per file is a level-match trim measured offline with ffmpeg's EBU R128
 * meter: loops land around -26 LUFS, distant visitors lower, footsteps lowest, and
 * every file keeps at least 1 dB of peak headroom. The roar and rattle ship very
 * hot (~-10 LUFS) and come down ~22 dB; the swamp and reptile-room beds ship near
 * -52 LUFS and come up.
 */

export type LayerKind = 'loop' | 'oneshot';

export interface SoundFile {
  url: string;
  gainDb: number;
}

export interface LayerDef {
  id: string;
  name: string;
  kind: LayerKind;
  /** OKLCH hue that tints this layer's glow and tile. */
  hue: number;
  icon: IconName;
  files: SoundFile[];
  /** Defaults when first toggled on. */
  defaultVolume: number;
  /** 0 = rare, 1 = often. One-shots only. */
  defaultFrequency?: number;
  /** Max stereo spread for one-shots (0..1). */
  spread?: number;
  custom?: boolean;
}

export type IconName =
  | 'trees'
  | 'rain'
  | 'swamp'
  | 'houseboat'
  | 'waves'
  | 'reptile'
  | 'thunder'
  | 'owl'
  | 'hiss'
  | 'rattle'
  | 'roar'
  | 'footsteps'
  | 'sparkle';

const s = (name: string, gainDb: number): SoundFile => ({
  url: `${import.meta.env.BASE_URL}sounds/${name}.mp3`,
  gainDb,
});

export const BUILT_IN_LAYERS: LayerDef[] = [
  {
    id: 'forest-night-bed',
    name: 'Forest night',
    kind: 'loop',
    hue: 148,
    icon: 'trees',
    files: [s('forest-night-bed', -8.8)],
    defaultVolume: 0.7,
  },
  {
    id: 'steady-rain',
    name: 'Steady rain',
    kind: 'loop',
    hue: 232,
    icon: 'rain',
    files: [s('steady-rain', 6.1)],
    defaultVolume: 0.65,
  },
  {
    id: 'louisiana-swamp-night',
    name: 'Swamp night',
    kind: 'loop',
    hue: 118,
    icon: 'swamp',
    files: [s('louisiana-swamp-night', 25.6)],
    defaultVolume: 0.7,
  },
  {
    id: 'rain-on-houseboat-roof',
    name: 'Houseboat roof',
    kind: 'loop',
    hue: 205,
    icon: 'houseboat',
    files: [s('rain-on-houseboat-roof', 19.4)],
    defaultVolume: 0.65,
  },
  {
    id: 'waves-on-fishing-boat',
    name: 'Fishing boat',
    kind: 'loop',
    hue: 192,
    icon: 'waves',
    files: [s('waves-on-fishing-boat', 1.8)],
    defaultVolume: 0.6,
  },
  {
    id: 'warm-reptile-room',
    name: 'Reptile room',
    kind: 'loop',
    hue: 52,
    icon: 'reptile',
    files: [s('warm-reptile-room', 27.6)],
    defaultVolume: 0.6,
  },
  {
    id: 'distant-thunder',
    name: 'Distant thunder',
    kind: 'oneshot',
    hue: 268,
    icon: 'thunder',
    files: [s('distant-thunder-1', -3.5), s('distant-thunder-2', 6.6)],
    defaultVolume: 0.7,
    defaultFrequency: 0.35,
    spread: 0.6,
  },
  {
    id: 'owl-hoots',
    name: 'Owls',
    kind: 'oneshot',
    hue: 84,
    icon: 'owl',
    files: [s('owl-hoots-1', -14.0), s('owl-hoots-2', -0.2)],
    defaultVolume: 0.6,
    defaultFrequency: 0.3,
    spread: 0.85,
  },
  {
    id: 'snake-hiss',
    name: 'Snake hiss',
    kind: 'oneshot',
    hue: 136,
    icon: 'hiss',
    files: [s('snake-hiss', 3.7)],
    defaultVolume: 0.5,
    defaultFrequency: 0.2,
    spread: 0.7,
  },
  {
    id: 'rattlesnake-rattle',
    name: 'Rattlesnake',
    kind: 'oneshot',
    hue: 64,
    icon: 'rattle',
    files: [s('rattlesnake-rattle', -23.1)],
    defaultVolume: 0.45,
    defaultFrequency: 0.15,
    spread: 0.7,
  },
  {
    id: 'distant-big-cat-roar',
    name: 'Big cat, far off',
    kind: 'oneshot',
    hue: 32,
    icon: 'roar',
    files: [s('distant-big-cat-roar-1', -22.7), s('distant-big-cat-roar-2', -20.8)],
    defaultVolume: 0.45,
    defaultFrequency: 0.12,
    spread: 0.8,
  },
  {
    id: 'grassy-footsteps',
    name: 'Footsteps in grass',
    kind: 'oneshot',
    hue: 98,
    icon: 'footsteps',
    files: [s('grassy-footsteps-1', 24.1), s('grassy-footsteps-2', 9.8)],
    defaultVolume: 0.4,
    defaultFrequency: 0.2,
    spread: 0.9,
  },
];

/** Hues assigned to user-generated sounds, cycled in order. */
export const CUSTOM_HUES = [300, 175, 20, 250, 110, 340];

/** Map a 0..1 frequency control to a mean interval between one-shots, in seconds. */
export function frequencyToMeanInterval(freq: number): number {
  // Exponential: rare = ~3 min, often = ~7 s.
  const rare = 180;
  const often = 7;
  return rare * Math.pow(often / rare, Math.min(1, Math.max(0, freq)));
}

export function frequencyLabel(freq: number): string {
  const mean = frequencyToMeanInterval(freq);
  if (mean >= 90) return 'Rare';
  if (mean >= 40) return 'Now and then';
  if (mean >= 18) return 'Often';
  return 'Constant';
}
