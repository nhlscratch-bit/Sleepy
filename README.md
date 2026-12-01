# Sleepy

A calm, nocturnal nature-sound mixer for winding down after a night shift. It's a static website (Vite + React + TypeScript) with no backend, deployed to GitHub Pages at `/Sleepy/`.

## Features
- **Mixer**: 6 gapless loop beds and 6 randomized "visitor" one-shots, each with its own switch and volume. Visitors also have a how-often control and get random variant, level, stereo pan and a hair of pitch on each visit. There's a master volume, All on / All off, and a sleep timer (15/30/60/90 min) that fades out over the last 2 minutes.
- **Mixes**: five built-in scenes (Forest Storm, Swamp Houseboat, …), plus saved mixes you can recall, rename, replace and delete (IndexedDB).
- **Create**: generate new layers from a text prompt with your own ElevenLabs key.
- **Watch**: a YouTube video plays while your mix keeps going underneath, with a balance control, recents, and optional search (YouTube Data API key).

All keys stay on the device, in IndexedDB. Nothing is committed and nothing goes to any server except ElevenLabs and YouTube.

## Audio notes
- Loops are decoded once and their seam is pre-crossfaded (1.5 s equal-power), then played with `AudioBufferSourceNode.loop`. There's no `<audio loop>`, so no gap or click at the wrap.
- Every bundled file has a level-match trim in `src/audio/catalog.ts`, measured with ffmpeg EBU R128. The roar and rattle come down about 22 dB and the footsteps sit lowest. A soft limiter on the master bus prevents clipping when everything is on.
- On iOS the mix is routed through a media-stream `<audio>` element and uses `navigator.audioSession = 'playback'` plus Media Session, so it can keep playing behind the lock screen as far as Safari allows. There's a toggle in Settings if a device misbehaves.

## Develop
```bash
npm install
npm run dev      # http://localhost:5173/Sleepy/
npm run build    # type-check + production build into dist/
```

## Deploy
`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`. In the repo settings, Pages → Source must be **GitHub Actions**.
