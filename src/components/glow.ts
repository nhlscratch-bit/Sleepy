import { engine } from '../audio/engine';

/**
 * One shared animation loop drives every active tile's glow from its real audio
 * level, writing a CSS variable straight onto that tile (not a parent), so only
 * that tile restyles. Skipped entirely under reduced motion.
 */
const tiles = new Map<string, { el: HTMLElement; v: number }>();
let raf = 0;
const reduce = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

function frame() {
  raf = 0;
  if (!engine.playing || document.hidden) {
    tiles.forEach((t) => {
      if (t.v !== 0) {
        t.v = 0;
        t.el.style.setProperty('--lvl', '0');
      }
    });
    schedule(250);
    return;
  }
  tiles.forEach((t, id) => {
    const rms = engine.level(id);
    const db = 20 * Math.log10(Math.max(rms, 1e-6));
    const target = Math.min(1, Math.max(0, (db + 52) / 34));
    // Fast attack, slow release: thunder blooms, then settles.
    const k = target > t.v ? 0.35 : 0.06;
    const v = t.v + (target - t.v) * k;
    if (Math.abs(v - t.v) > 0.004) {
      t.v = v;
      t.el.style.setProperty('--lvl', v.toFixed(3));
    }
  });
  schedule();
}

function schedule(delay = 0) {
  if (raf || reduce?.matches || tiles.size === 0) return;
  if (delay) {
    raf = window.setTimeout(() => {
      raf = 0;
      raf = requestAnimationFrame(frame);
    }, delay) as unknown as number;
  } else raf = requestAnimationFrame(frame);
}

export function registerGlow(id: string, el: HTMLElement | null) {
  if (el) {
    tiles.set(id, { el, v: 0 });
    schedule();
  } else tiles.delete(id);
}

engine.subscribe(() => schedule());
