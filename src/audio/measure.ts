import { gainForChannel } from '../lib/gains'
import type { SoundKind } from '../lib/elevenlabs'

export function gainForBuffer(buffer: AudioBuffer, kind: SoundKind): number {
  const data = buffer.getChannelData(0)
  const step = Math.max(1, Math.floor(data.length / 250000))
  let peak = 0
  let sum = 0
  let count = 0
  for (let i = 0; i < data.length; i += step) {
    const sample = data[i]
    const abs = sample < 0 ? -sample : sample
    if (abs > peak) peak = abs
    sum += sample * sample
    count += 1
  }
  const rms = Math.sqrt(sum / Math.max(1, count))
  return gainForChannel(peak, rms, kind)
}

export function loopRegion(buffer: AudioBuffer): { offset: number; duration: number } {
  const data = buffer.getChannelData(0)
  const rate = buffer.sampleRate
  const maxTrim = Math.floor(rate * 0.25)
  const threshold = 0.004
  let lead = 0
  while (lead < maxTrim && Math.abs(data[lead] ?? 0) < threshold) lead += 1
  let tail = 0
  while (tail < maxTrim && Math.abs(data[data.length - 1 - tail] ?? 0) < threshold) tail += 1
  const offset = lead / rate
  const duration = Math.max(0.5, buffer.duration - offset - tail / rate)
  return { offset, duration }
}
