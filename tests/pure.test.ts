import { describe, expect, it } from 'vitest'
import { elevenLabsErrorMessage, soundGenerationBody } from '../src/lib/elevenlabs'
import { dbToGain, fileGain, meanInterval, ONE_SHOT_DB } from '../src/lib/gains'
import { PRESETS, mixSummary } from '../src/lib/presets'
import { parseYouTubeId, youtubeSearchUrl } from '../src/lib/youtube'

describe('level trims', () => {
  it('turns the near-full-scale roars and rattle down', () => {
    expect(-0.4 + ONE_SHOT_DB['distant-big-cat-roar-1.mp3']).toBeCloseTo(-22, 1)
    expect(-0.1 + ONE_SHOT_DB['rattlesnake-rattle.mp3']).toBeCloseTo(-20, 1)
    expect(fileGain('distant-big-cat-roar-1.mp3')).toBeLessThan(0.1)
    expect(fileGain('rattlesnake-rattle.mp3')).toBeLessThan(0.12)
    expect(fileGain('distant-big-cat-roar-1.mp3')).toBeCloseTo(dbToGain(-21.6), 4)
  })

  it('lifts footsteps only as far as a low peak', () => {
    expect(-34.5 + ONE_SHOT_DB['grassy-footsteps-1.mp3']).toBeCloseTo(-24, 1)
    expect(-29 + ONE_SHOT_DB['grassy-footsteps-2.mp3']).toBeCloseTo(-24, 1)
    expect(ONE_SHOT_DB['grassy-footsteps-1.mp3']).toBeGreaterThan(0)
  })
})

describe('presets', () => {
  it('builds Forest Storm from the bundled layers', () => {
    const forest = PRESETS.find((preset) => preset.name === 'Forest Storm')
    expect(forest).toBeTruthy()
    const ids = forest!.layers.map((layer) => layer.id)
    for (const id of ['forest', 'rain', 'thunder', 'owl', 'snake', 'cat', 'steps']) {
      expect(ids).toContain(id)
    }
    expect(forest!.layers.find((layer) => layer.id === 'steps')!.volume).toBeLessThanOrEqual(0.5)
  })

  it('builds Swamp Houseboat from swamp and roof rain', () => {
    const swamp = PRESETS.find((preset) => preset.name === 'Swamp Houseboat')
    const ids = swamp!.layers.map((layer) => layer.id)
    expect(ids).toContain('swamp')
    expect(ids).toContain('roof')
  })

  it('summarizes the first layers', () => {
    const names = new Map([
      ['forest', 'Forest night'],
      ['rain', 'Steady rain'],
    ])
    expect(mixSummary(PRESETS[0], names)).toContain('Forest night')
  })
})

describe('one-shot spacing', () => {
  it('fires more often as the frequency control rises', () => {
    expect(meanInterval('thunder', 0)).toBeGreaterThan(meanInterval('thunder', 1))
    expect(meanInterval('steps', 1)).toBeLessThan(meanInterval('cat', 1))
    expect(meanInterval('unknown', 0.5)).toBeGreaterThan(0)
  })
})

describe('ElevenLabs request', () => {
  it('asks for a seamless loop with the current model', () => {
    const body = soundGenerationBody({
      text: '  crickets near a creek  ',
      kind: 'loop',
      durationSeconds: 22,
      promptInfluence: 0.3,
    })
    expect(body.text).toBe('crickets near a creek')
    expect(body.loop).toBe(true)
    expect(body.duration_seconds).toBe(22)
    expect(body.prompt_influence).toBe(0.3)
    expect(body.model_id).toBe('eleven_text_to_sound_v2')
  })

  it('clamps duration and marks one-shots', () => {
    const body = soundGenerationBody({
      text: 'owl',
      kind: 'oneshot',
      durationSeconds: 90,
      promptInfluence: 2,
    })
    expect(body.loop).toBe(false)
    expect(body.duration_seconds).toBe(30)
    expect(body.prompt_influence).toBe(1)
  })

  it('explains an invalid key without repeating it', () => {
    const message = elevenLabsErrorMessage(
      401,
      JSON.stringify({ detail: { message: 'Invalid API key', status: 'invalid_api_key' } }),
    )
    expect(message).toMatch(/didn't accept that key/i)
    expect(message).not.toMatch(/sk_/)
  })
})

describe('YouTube links', () => {
  const id = 'dQw4w9WgXcQ'

  it('accepts ids and the common URL shapes', () => {
    expect(parseYouTubeId(id)).toBe(id)
    expect(parseYouTubeId(`https://www.youtube.com/watch?v=${id}`)).toBe(id)
    expect(parseYouTubeId(`https://youtu.be/${id}`)).toBe(id)
    expect(parseYouTubeId(`https://www.youtube.com/shorts/${id}`)).toBe(id)
    expect(parseYouTubeId(`https://www.youtube.com/embed/${id}?rel=0`)).toBe(id)
    expect(parseYouTubeId('not a video')).toBeNull()
  })

  it('builds a search URL with the key only in the query', () => {
    const url = youtubeSearchUrl('test-key', 'night rain')
    expect(url.startsWith('https://www.googleapis.com/youtube/v3/search')).toBe(true)
    expect(url).toContain('q=night+rain')
    expect(url).toContain('key=test-key')
  })
})
