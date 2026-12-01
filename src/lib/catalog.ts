import { fileGain } from './gains'
import type { SoundKind } from './elevenlabs'

export type LayerGroup = 'bed' | 'event' | 'custom'

export type CatalogAsset = {
  file: string
  gain: number
}

export type CatalogLayer = {
  id: string
  name: string
  detail: string
  kind: SoundKind
  group: LayerGroup
  profile: string
  assets: CatalogAsset[]
}

function bed(id: string, name: string, detail: string, file: string): CatalogLayer {
  return {
    id,
    name,
    detail,
    kind: 'loop',
    group: 'bed',
    profile: id,
    assets: [{ file, gain: fileGain(file) }],
  }
}

function shot(
  id: string,
  name: string,
  detail: string,
  profile: string,
  files: string[],
): CatalogLayer {
  return {
    id,
    name,
    detail,
    kind: 'oneshot',
    group: 'event',
    profile,
    assets: files.map((file) => ({ file, gain: fileGain(file) })),
  }
}

export const CATALOG: CatalogLayer[] = [
  bed('forest', 'Forest night', 'Insects and night air', 'forest-night-bed-30s.mp3'),
  bed('rain', 'Steady rain', 'Even, close rain', 'steady-rain-30s.mp3'),
  bed('swamp', 'Louisiana swamp', 'Wet woods, far off', 'louisiana-swamp-night-30s.mp3'),
  bed('roof', 'Rain on the roof', 'On a houseboat', 'rain-on-houseboat-roof-30s.mp3'),
  bed('waves', 'Boat waves', 'Against the hull', 'waves-on-fishing-boat-30s.mp3'),
  bed('reptile', 'Reptile room', 'Warm room tone', 'warm-reptile-room-30s.mp3'),
  shot('thunder', 'Thunder', 'A long way off', 'thunder', [
    'distant-thunder-1.mp3',
    'distant-thunder-2.mp3',
  ]),
  shot('owl', 'Owls', 'Two birds, not together', 'owl', ['owl-hoots-1.mp3', 'owl-hoots-2.mp3']),
  shot('snake', 'Snake', 'A short hiss', 'snake', ['snake-hiss.mp3']),
  shot('rattle', 'Rattlesnake', 'Dry and close', 'rattle', ['rattlesnake-rattle.mp3']),
  shot('cat', 'Big cat', 'Distant, not often', 'cat', [
    'distant-big-cat-roar-1.mp3',
    'distant-big-cat-roar-2.mp3',
  ]),
  shot('steps', 'Footsteps', 'Low, through grass', 'steps', [
    'grassy-footsteps-1.mp3',
    'grassy-footsteps-2.mp3',
  ]),
]

export function layerNames(): Map<string, string> {
  return new Map(CATALOG.map((layer) => [layer.id, layer.name]))
}
