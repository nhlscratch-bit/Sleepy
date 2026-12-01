export type MixLayer = {
  id: string
  on: boolean
  volume: number
  frequency: number
}

export type Mix = {
  id: string
  name: string
  builtin: boolean
  layers: MixLayer[]
  updatedAt: number
}

function on(id: string, volume: number, frequency = 0.35): MixLayer {
  return { id, on: true, volume, frequency }
}

export const PRESETS: Mix[] = [
  {
    id: 'preset-forest-storm',
    name: 'Forest Storm',
    builtin: true,
    updatedAt: 0,
    layers: [
      on('forest', 0.78),
      on('rain', 0.62),
      on('thunder', 0.5, 0.38),
      on('owl', 0.5, 0.44),
      on('snake', 0.38, 0.3),
      on('cat', 0.56, 0.22),
      on('steps', 0.4, 0.32),
    ],
  },
  {
    id: 'preset-swamp-houseboat',
    name: 'Swamp Houseboat',
    builtin: true,
    updatedAt: 0,
    layers: [
      on('swamp', 0.8),
      on('roof', 0.74),
      on('waves', 0.46),
      on('thunder', 0.34, 0.24),
      on('snake', 0.4, 0.34),
      on('rattle', 0.32, 0.2),
    ],
  },
  {
    id: 'preset-reptile-room',
    name: 'Reptile Room',
    builtin: true,
    updatedAt: 0,
    layers: [
      on('reptile', 0.84),
      on('snake', 0.46, 0.4),
      on('rattle', 0.38, 0.32),
    ],
  },
]

export function mixSummary(mix: Mix, names: Map<string, string>): string {
  const active = mix.layers.filter((layer) => layer.on)
  if (active.length === 0) return 'Everything off'
  const labels = active.slice(0, 3).map((layer) => names.get(layer.id) ?? 'Saved sound')
  const extra = active.length - labels.length
  return extra > 0 ? `${labels.join(', ')} +${extra}` : labels.join(', ')
}
