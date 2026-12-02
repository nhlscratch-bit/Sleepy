import { toast } from 'sonner';
import { useApp } from '../state/store';

declare const __BUILD_ID__: string;

let checking = false;

/** Reload with a cache-busting query so the newest page is fetched, not a cached copy. */
function reloadFresh(id: string) {
  const url = new URL(location.href);
  url.searchParams.set('v', id.replace(/\D/g, '').slice(0, 14));
  location.replace(url.toString());
}
let announced = false;

/**
 * Compare the running build with the deployed one. If a newer build is live,
 * reload straight away when nothing is playing; otherwise offer a reload so a
 * mix or video is never cut off.
 */
export async function checkForUpdate() {
  if (import.meta.env.DEV || checking || announced) return;
  checking = true;
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const { id } = (await res.json()) as { id?: string };
    if (!id || id === __BUILD_ID__) return;
    const s = useApp.getState();
    // Only ever auto-reload once per new version, so a stale cached page can't loop.
    let tried: string | null = null;
    try {
      tried = sessionStorage.getItem('sleepy:reloaded-for');
    } catch {
      /* storage blocked */
    }
    if (!s.playing && !s.videoPlaying && tried !== id) {
      try {
        sessionStorage.setItem('sleepy:reloaded-for', id);
      } catch {
        /* storage blocked */
      }
      reloadFresh(id);
      return;
    }
    announced = true;
    toast('A new version of Sleepy is ready', {
      duration: Infinity,
      action: { label: 'Update', onClick: () => reloadFresh(id) },
    });
  } catch {
    /* offline: try again next time */
  } finally {
    checking = false;
  }
}

export function startUpdateChecks() {
  setTimeout(checkForUpdate, 2000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate();
  });
  setInterval(checkForUpdate, 30 * 60 * 1000);
}
