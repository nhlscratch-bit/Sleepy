import { useEffect, useState } from 'react';
import { useApp } from '../state/store';

export function formatClock(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/** Remaining sleep-timer time as text, re-rendering once a second while set. */
export function useTimerText(): string | null {
  const timer = useApp((s) => s.timer);
  const [, force] = useState(0);
  useEffect(() => {
    if (!timer) return;
    const id = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [timer]);
  if (!timer) return null;
  return formatClock((timer.endsAt - Date.now()) / 1000);
}
