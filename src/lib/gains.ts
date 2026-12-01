/** One-shot trims in dB, from measured file peaks.
 *  distant-big-cat-roar-1 peaked at -0.4 dBFS → -22.
 *  rattlesnake-rattle peaked at -0.1 dBFS → -20.
 *  Footsteps stay low: peaks land at -24 dBFS, loud enough to read and quiet in the mix.
 *  Beds are loudness-matched in the files (about -20 LUFS) and use gain 1.
 */
export const ONE_SHOT_DB: Record<string, number> = {
  'distant-thunder-1.mp3': -11.2,
  'distant-thunder-2.mp3': -5.5,
  'owl-hoots-1.mp3': -11.1,
  'owl-hoots-2.mp3': 2.6,
  'snake-hiss.mp3': 11,
  'rattlesnake-rattle.mp3': -19.9,
  'distant-big-cat-roar-1.mp3': -21.6,
  'distant-big-cat-roar-2.mp3': -17,
  'grassy-footsteps-1.mp3': 10.5,
  'grassy-footsteps-2.mp3': 5,
}

export function dbToGain(db: number): number {
  return 10 ** (db / 20)
}

export function fileGain(file: string): number {
  const db = ONE_SHOT_DB[file]
  if (db == null) return 1
  return dbToGain(db)
}

/** Rare interval at frequency 0, often interval at frequency 1, in seconds. */
export const INTERVALS: Record<string, readonly [number, number]> = {
  thunder: [150, 26],
  owl: [95, 14],
  snake: [110, 16],
  rattle: [120, 18],
  cat: [210, 36],
  steps: [48, 9],
  custom: [80, 12],
}

export function meanInterval(profile: string, frequency: number): number {
  const pair = INTERVALS[profile] ?? INTERVALS.custom
  const t = Math.min(1, Math.max(0, frequency))
  return pair[0] + (pair[1] - pair[0]) * t
}

export function gainForChannel(
  peak: number,
  rms: number,
  kind: 'loop' | 'oneshot',
): number {
  const peakDb = 20 * Math.log10(Math.max(peak, 1e-7))
  const rmsDb = 20 * Math.log10(Math.max(rms, 1e-7))
  let gainDb: number
  if (kind === 'loop') {
    gainDb = -20 - rmsDb
    if (peakDb + gainDb > -6) gainDb = -6 - peakDb
  } else {
    gainDb = -18 - peakDb
    if (peakDb + gainDb > -12) gainDb = -12 - peakDb
  }
  return dbToGain(gainDb)
}
