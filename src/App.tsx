import { useEffect } from 'react';
import { Toaster, toast } from 'sonner';
import { BUILT_IN_LAYERS } from './audio/catalog';
import { engine } from './audio/engine';
import { Ambient, MiniPlayer, TabBar, useMiniShown } from './components/Shell';
import { CreateScreen } from './screens/Create';
import { MixerScreen } from './screens/Mixer';
import { MixesScreen } from './screens/Mixes';
import { SettingsSheet } from './screens/Settings';
import { WatchScreen } from './screens/Watch';
import { startUpdateChecks } from './lib/updates';
import { useApp } from './state/store';

function useMediaSession() {
  const playing = useApp((s) => s.playing);
  const name = useApp((s) => s.current.name);
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const art = `${import.meta.env.BASE_URL}apple-touch-icon.png`;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: name ?? 'Your mix',
      artist: 'Sleepy',
      album: 'Nature mixer',
      artwork: [{ src: art, sizes: '180x180', type: 'image/png' }],
    });
  }, [name]);
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }, [playing]);
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(a, h);
      } catch {
        /* unsupported action */
      }
    };
    set('play', () => useApp.getState().play());
    set('pause', () => useApp.getState().pause());
    set('stop', () => useApp.getState().pause());
    return () => {
      set('play', null);
      set('pause', null);
      set('stop', null);
    };
  }, []);
}

export function App() {
  const tab = useApp((s) => s.tab);
  const mini = useMiniShown();
  useMediaSession();

  useEffect(() => {
    useApp.getState().init();
    startUpdateChecks();
    engine.onError = (def) => toast.error(`Couldn’t load ${def.name}. Check your connection and try again.`);
    // Sleep timer heartbeat. Uses wall-clock time, so it stays right after the phone sleeps.
    const id = setInterval(() => useApp.getState().tickTimer(), 1000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        useApp.getState().tickTimer();
        const s = useApp.getState();
        if (s.playing && engine.ctx && engine.ctx.state !== 'running') engine.ctx.resume().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Warm the loop buffers once the user first interacts, so the first tap after that is instant.
  useEffect(() => {
    const warm = () => {
      engine.preload(BUILT_IN_LAYERS.filter((d) => d.kind === 'loop'));
      window.removeEventListener('pointerdown', warm);
    };
    window.addEventListener('pointerdown', warm, { once: true });
    return () => window.removeEventListener('pointerdown', warm);
  }, []);

  return (
    <>
      <Ambient />
      <div className="app" data-mini={mini}>
        <main>
          {tab === 'mixer' && <MixerScreen />}
          {tab === 'mixes' && <MixesScreen />}
          {tab === 'create' && <CreateScreen />}
          <WatchScreen active={tab === 'watch'} />
        </main>
      </div>
      <MiniPlayer />
      <TabBar />
      <SettingsSheet />
      <Toaster theme="dark" position="top-center" offset="calc(env(safe-area-inset-top, 0px) + 12px)" />
    </>
  );
}
