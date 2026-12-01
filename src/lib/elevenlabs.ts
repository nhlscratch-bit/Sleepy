export type SoundKind = 'loop' | 'oneshot'

export type SoundRequest = {
  text: string
  kind: SoundKind
  durationSeconds: number
  promptInfluence: number
}

export function soundGenerationBody(input: SoundRequest) {
  const duration = Math.min(30, Math.max(0.5, input.durationSeconds))
  const influence = Math.min(1, Math.max(0, input.promptInfluence))
  return {
    text: input.text.trim(),
    loop: input.kind === 'loop',
    duration_seconds: Math.round(duration * 10) / 10,
    prompt_influence: Math.round(influence * 100) / 100,
    model_id: 'eleven_text_to_sound_v2' as const,
  }
}

export function elevenLabsErrorMessage(status: number, body: string): string {
  let message = ''
  try {
    const json = JSON.parse(body) as { detail?: unknown; message?: unknown }
    const detail = json.detail
    if (typeof detail === 'string') message = detail
    else if (detail && typeof detail === 'object' && 'message' in detail) {
      const nested = (detail as { message?: unknown }).message
      if (typeof nested === 'string') message = nested
    } else if (typeof json.message === 'string') message = json.message
  } catch {
    message = ''
  }
  if (status === 401 || /invalid api key|unauthorized/i.test(message)) {
    return "ElevenLabs didn't accept that key. Check it in Settings and try again."
  }
  if (status === 429) return 'ElevenLabs is rate-limiting this key. Wait a moment and try again.'
  if (status === 422) {
    return message || 'ElevenLabs could not use that description. Try a shorter one.'
  }
  if (message) return message
  return `ElevenLabs returned an error (${status}). Try again.`
}

export async function requestSound(key: string, input: SoundRequest, signal: AbortSignal) {
  const body = soundGenerationBody(input)
  let response: Response
  try {
    response = await fetch(
      'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128',
      {
        method: 'POST',
        signal,
        headers: {
          'content-type': 'application/json',
          accept: 'audio/mpeg',
          'xi-api-key': key,
        },
        body: JSON.stringify(body),
      },
    )
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new Error('Could not reach ElevenLabs. Check your connection and try again.')
  }
  if (!response.ok) {
    const text = await response.text()
    throw new Error(elevenLabsErrorMessage(response.status, text))
  }
  const type = response.headers.get('content-type') ?? ''
  if (type.includes('json') || type.startsWith('text/')) {
    const text = await response.text()
    throw new Error(elevenLabsErrorMessage(response.status, text))
  }
  return response.blob()
}
