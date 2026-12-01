# Sleepy

A personal wind-down mixer for the morning after a night shift. It is a static installable web app: sound layers, saved mixes, optional ElevenLabs sound generation, and a YouTube player that sits under the mix. There is no backend.

Source assets (the original MP3s and the design-skill archive) are on the GitHub release [assets-v1](https://github.com/nhlscratch-bit/Sleepy/releases/tag/assets-v1).

## Run it

```bash
npm install
npm test
npm run dev
```

The dev server uses the same base path as GitHub Pages, so open `http://localhost:5173/Sleepy/`.

```bash
npm run build
npm run preview
```

Preview serves the production build, including the service worker, at `http://localhost:4173/Sleepy/`.

## Add it to the home screen

Use the installed icon, not a Safari tab. Background audio is more reliable that way.

**iPhone**

1. Open the Pages URL in Safari (a link inside another app often will not install).
2. Tap Share, then **Add to Home Screen**.
3. Open Sleepy from the icon and press **Play**.

**Android**

1. Open the URL in Chrome.
2. Use the browser menu and tap **Install app** or **Add to Home screen**.

The first launch can offer the same steps inside the app. Dismiss it with **Not now** if you already installed it.

## Keys

Both keys are optional until you use the feature that needs them. They are saved in IndexedDB on the device only. They are not in the repo, the build, or any request until you generate a sound or search YouTube.

| Key | Where | Used for |
| --- | --- | --- |
| ElevenLabs API key | Settings | **Create a sound** |
| YouTube Data API key | Settings | Search on the Watch tab |

Playback of a pasted YouTube link does not need a key. The player is the YouTube IFrame Player API.

If you later publish the site, restrict the YouTube key by HTTP referrer. Anyone who can open the phone can read the keys from storage; that is true of any client-only app.

## Sound

Every layer has its own switch and volume. Beds loop together. Thunder, owls, the snake, the rattlesnake, the big cat, and footsteps are one-shots: they fire on their own, with a **How often** control, and each hit is a little quieter or louder and a little off-center.

Loops are scheduled on the Web Audio clock with a short equal-ish crossfade, not an `<audio loop>` element, so the seam does not click. One-shots and the next loop slices are queued ahead (about 90 minutes) so a locked screen does not depend on a JavaScript timer.

Beds in `public/sounds` were loudness-matched to about −20 LUFS with a constant-gain ffmpeg `loudnorm` pass, so the loop shape stays intact. One-shots are the original files. Gains in `src/lib/gains.ts` bring them into the mix:

- `distant-big-cat-roar-1` peaked near −0.4 dBFS and is trimmed to about −22 dBFS.
- `rattlesnake-rattle` peaked near −0.1 dBFS and is trimmed to about −20 dBFS.
- Grassy footsteps stay low: both files land near a −24 dBFS peak, audible and under the beds.

A gentle compressor on the master bus keeps a full mix from clipping. Presets: **Forest Storm**, **Swamp Houseboat**, and **Reptile Room**. Mixes you save live in IndexedDB on this phone.

## Create a sound

Settings → paste an ElevenLabs key → Mixer → **Create a sound**. Describe it, choose loop or one-shot, set a duration, then generate. The app calls `POST https://api.elevenlabs.io/v1/sound-generation` with `model_id: eleven_text_to_sound_v2`, `duration_seconds`, `prompt_influence`, and `loop: true` for loops. The output format is `mp3_44100_128`.

A browser on this origin is allowed to call that API directly. A preflight and a rejected test key both returned `access-control-allow-origin: *`. No proxy is required. An invalid key is reported on the form and is not stored in the page URL.

## YouTube

Paste a link or id on Watch. The mix keeps its own output. **Mix** and **Video** are separate volumes. Recent videos stay on the device. Search appears after a YouTube Data API key is saved. That API also allows this origin.

## iOS, the lock screen, and what a website cannot promise

Sleepy does as much as a home-screen web app can:

- Audio starts from a tap. Autoplay is blocked until then.
- The mix is rendered with the Web Audio API and played through a hidden `<audio>` element fed by a `MediaStream`. iOS treats that element as media, which is the reliable way to keep a generated mix alive.
- When `navigator.audioSession` exists (iOS 16.4+), the session type is set to `playback`, including past the silent switch.
- The Media Session API shows **Sleepy** on the lock screen with play and pause. Seek, next, and previous are cleared because there is no track to scrub.
- Loop crossfades and one-shots are scheduled on the audio clock, not with `setInterval`, because iOS freezes page timers in the background.
- The sleep timer fades the master gain on the audio clock over the last 12 seconds, so the fade still happens if JavaScript is frozen. The countdown on screen catches up when you look again.

Limits that remain:

- iOS can still discard a home-screen web app after a long lock or under memory pressure. The mix stops. Open Sleepy and press Play.
- About 90 minutes of audio is queued at a time. While the page is alive it keeps extending that queue. If iOS freezes the page for longer than the queue, the mix ends until you open it.
- YouTube’s iframe can take the iOS audio session. If the mix drops out, pause the video or press Play on the mixer.
- A Safari tab is weaker than the home-screen icon. Safari may suspend the tab as soon as you leave it.
- This is not a native audio background mode. It is the furthest a PWA can go.

## Offline

The service worker caches the app shell and the bundled MP3s. Mixes, keys, and sounds you generated are in IndexedDB and work offline. YouTube and ElevenLabs need a network.

## GitHub Pages

`.github/workflows/pages.yml` tests, builds, and deploys to GitHub Pages with base path `/Sleepy/`. The site URL, once Pages is serving it, is:

`https://nhlscratch-bit.github.io/Sleepy/`

The repository is private. GitHub Pages on a private repository requires GitHub Pro, Team, or Enterprise. This project does not change the repository’s visibility. If the deploy job fails with a plan or permissions error, either make the repository public or deploy the `dist/` folder to any other free static host (Cloudflare Pages, Netlify) and keep `base` in `vite.config.ts` matched to that path.

## Stack

Vite, React, and TypeScript. Audio is the Web Audio API. Persistence is IndexedDB. The service worker comes from `vite-plugin-pwa`.
