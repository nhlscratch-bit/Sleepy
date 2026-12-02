import { store as db, type CustomSound, type RecentVideo, type SavedMix, type Settings } from './db';

/**
 * One-file backup of everything Sleepy keeps on this device, so a cleared
 * browser, a new phone or the future native app can restore it in one tap.
 */
interface BackupFile {
  app: 'sleepy';
  version: 1;
  exportedAt: string;
  mixes: SavedMix[];
  sounds: (Omit<CustomSound, 'blob'> & { audio: string; type: string })[];
  recents: RecentVideo[];
  settings?: Settings;
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

async function dataUrlToBlob(url: string): Promise<Blob> {
  return (await fetch(url)).blob();
}

export async function exportBackup(includeKeys: boolean): Promise<File> {
  const [mixes, sounds, recents, settings] = await Promise.all([
    db.listMixes(),
    db.listSounds(),
    db.listRecents(),
    db.get<Settings>('settings'),
  ]);
  const data: BackupFile = {
    app: 'sleepy',
    version: 1,
    exportedAt: new Date().toISOString(),
    mixes,
    sounds: await Promise.all(
      sounds.map(async ({ blob, ...rest }) => ({ ...rest, type: blob.type || 'audio/mpeg', audio: await blobToDataUrl(blob) })),
    ),
    recents,
    settings: includeKeys
      ? settings
      : settings
        ? { lockScreenMode: settings.lockScreenMode, dailymotionPlayerId: settings.dailymotionPlayerId }
        : undefined,
  };
  const day = new Date().toISOString().slice(0, 10);
  return new File([JSON.stringify(data)], `sleepy-backup-${day}.json`, { type: 'application/json' });
}

export async function importBackup(file: File): Promise<{ mixes: number; sounds: number; keys: boolean }> {
  let data: BackupFile;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('That file isn’t a Sleepy backup.');
  }
  if (data?.app !== 'sleepy' || !Array.isArray(data.mixes)) throw new Error('That file isn’t a Sleepy backup.');

  for (const m of data.mixes) await db.putMix(m);
  for (const { audio, type, ...rest } of data.sounds ?? []) {
    const blob = await dataUrlToBlob(audio);
    await db.putSound({ ...rest, blob: new Blob([blob], { type }) });
  }
  for (const r of data.recents ?? []) await db.putRecent(r);
  const keys = Boolean(data.settings?.elevenLabsKey || data.settings?.youtubeKey);
  if (data.settings) {
    const current = (await db.get<Settings>('settings')) ?? {};
    await db.set('settings', { ...current, ...data.settings });
  }
  return { mixes: data.mixes.length, sounds: data.sounds?.length ?? 0, keys };
}

/** Ask the browser not to evict Sleepy's storage under pressure (granted silently on most devices). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
