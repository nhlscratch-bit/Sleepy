/**
 * ElevenLabs text-to-sound-effects client. Runs entirely in the browser with the
 * user's own key, which lives only in this device's IndexedDB.
 *
 * POST https://api.elevenlabs.io/v1/sound-generation
 *   header  xi-api-key
 *   body    { text, duration_seconds (0.5–30), prompt_influence (0–1), loop, model_id }
 *   returns audio/mpeg bytes
 */

const API = 'https://api.elevenlabs.io/v1';
export const SFX_MODEL = 'eleven_text_to_sound_v2';
export const MIN_DURATION = 0.5;
export const MAX_DURATION = 30;

export type SfxErrorKind = 'bad-key' | 'quota' | 'invalid' | 'rate' | 'network' | 'server' | 'aborted';

export class SfxError extends Error {
  constructor(public kind: SfxErrorKind, message: string) {
    super(message);
  }
}

export interface SfxRequest {
  text: string;
  durationSeconds: number;
  loop: boolean;
  promptInfluence: number;
}

async function readDetail(res: Response): Promise<{ status?: string; message?: string }> {
  try {
    const body = await res.json();
    const d = body?.detail;
    if (typeof d === 'string') return { message: d };
    if (Array.isArray(d)) return { message: d.map((x) => x?.msg).filter(Boolean).join('; ') };
    if (d && typeof d === 'object') return { status: d.status, message: d.message };
  } catch {
    /* not JSON */
  }
  return {};
}

function toError(res: Response, detail: { status?: string; message?: string }): SfxError {
  const status = (detail.status ?? '').toLowerCase();
  if (status.includes('quota') || status.includes('credits') || res.status === 402) {
    return new SfxError('quota', 'Your ElevenLabs account is out of credits for this. Top up or try a shorter sound.');
  }
  if (res.status === 401 || res.status === 403 || status.includes('api_key')) {
    return new SfxError('bad-key', 'ElevenLabs didn’t accept that API key. Check it in Settings.');
  }
  if (res.status === 422 || res.status === 400) {
    return new SfxError('invalid', detail.message || 'ElevenLabs couldn’t use that description. Try rewording it.');
  }
  if (res.status === 429) {
    return new SfxError('rate', 'ElevenLabs is busy right now. Wait a few seconds and try again.');
  }
  return new SfxError('server', `ElevenLabs had a problem (${res.status}). Try again in a moment.`);
}

export async function generateSound(key: string, req: SfxRequest, signal?: AbortSignal): Promise<ArrayBuffer> {
  let res: Response;
  try {
    res = await fetch(`${API}/sound-generation?output_format=mp3_44100_128`, {
      method: 'POST',
      signal,
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text: req.text,
        duration_seconds: Math.min(MAX_DURATION, Math.max(MIN_DURATION, req.durationSeconds)),
        prompt_influence: req.promptInfluence,
        loop: req.loop,
        model_id: SFX_MODEL,
      }),
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new SfxError('aborted', 'Cancelled.');
    throw new SfxError('network', 'Couldn’t reach ElevenLabs. Check your connection and try again.');
  }
  if (!res.ok) throw toError(res, await readDetail(res));
  const buf = await res.arrayBuffer();
  if (buf.byteLength < 512) throw new SfxError('server', 'ElevenLabs returned an empty sound. Try again.');
  return buf;
}

/** Cheap key check: reads the account's subscription. */
export async function checkKey(key: string): Promise<{ ok: true; credits?: string } | { ok: false; error: SfxError }> {
  try {
    const res = await fetch(`${API}/user/subscription`, { headers: { 'xi-api-key': key } });
    if (!res.ok) return { ok: false, error: toError(res, await readDetail(res)) };
    const j = await res.json().catch(() => ({}));
    const left =
      typeof j.character_limit === 'number' && typeof j.character_count === 'number'
        ? `${(j.character_limit - j.character_count).toLocaleString()} credits left`
        : undefined;
    return { ok: true, credits: left };
  } catch {
    return { ok: false, error: new SfxError('network', 'Couldn’t reach ElevenLabs. Check your connection.') };
  }
}
