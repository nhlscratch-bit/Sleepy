import type { MixLayerState } from '../lib/db';

export interface Preset {
  id: string;
  name: string;
  blurb: string;
  layers: Record<string, Partial<MixLayerState>>;
}

export const PRESETS: Preset[] = [
  {
    id: 'preset:forest-storm',
    name: 'Forest Storm',
    blurb: 'Rain in the canopy, thunder rolling in from far off.',
    layers: {
      'forest-night-bed': { volume: 0.68 },
      'steady-rain': { volume: 0.58 },
      'distant-thunder': { volume: 0.75, frequency: 0.45 },
      'owl-hoots': { volume: 0.4, frequency: 0.2 },
    },
  },
  {
    id: 'preset:swamp-houseboat',
    name: 'Swamp Houseboat',
    blurb: 'Rain on a tin roof over the bayou, frogs all around.',
    layers: {
      'louisiana-swamp-night': { volume: 0.7 },
      'rain-on-houseboat-roof': { volume: 0.7 },
      'distant-thunder': { volume: 0.5, frequency: 0.25 },
      'owl-hoots': { volume: 0.35, frequency: 0.18 },
    },
  },
  {
    id: 'preset:fishing-boat',
    name: 'Fishing Boat',
    blurb: 'Hull creaks and lapping water under a soft drizzle.',
    layers: {
      'waves-on-fishing-boat': { volume: 0.66 },
      'steady-rain': { volume: 0.32 },
      'owl-hoots': { volume: 0.3, frequency: 0.15 },
    },
  },
  {
    id: 'preset:reptile-house',
    name: 'Reptile House',
    blurb: 'Warm lamps, a slow hiss, a rattle now and then.',
    layers: {
      'warm-reptile-room': { volume: 0.66 },
      'steady-rain': { volume: 0.28 },
      'snake-hiss': { volume: 0.45, frequency: 0.25 },
      'rattlesnake-rattle': { volume: 0.35, frequency: 0.12 },
    },
  },
  {
    id: 'preset:night-walk',
    name: 'Night Walk',
    blurb: 'Through the tall grass, something big calling far away.',
    layers: {
      'forest-night-bed': { volume: 0.62 },
      'louisiana-swamp-night': { volume: 0.4 },
      'grassy-footsteps': { volume: 0.4, frequency: 0.3 },
      'distant-big-cat-roar': { volume: 0.42, frequency: 0.12 },
      'owl-hoots': { volume: 0.35, frequency: 0.22 },
    },
  },
];
