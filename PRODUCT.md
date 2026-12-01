# Sleepy

> Inferred from the owner's written brief (Dec 2026); no separate interview was run. Items marked *(assumed)* are inferences.

## Users and job
One person who works night shifts (7 PM–7 AM) and winds down in the morning, often in a darkened room in daylight hours, phone in hand, tired. The job: build a nature soundscape fast, start it with one tap, set a sleep timer, and maybe watch something quiet over it, without fiddling.

## What it does
- Layered nature sound mixer (gapless Web Audio loops plus randomized one-shots), master volume, sleep timer with fade-out.
- Saved named mixes plus shipped presets.
- Generates new layers with the owner's own ElevenLabs key (stored only on the device).
- YouTube playback over the mix with a video-vs-mix balance; optional YouTube Data API search.

## Platform
`web`: a plain website on GitHub Pages at `/Sleepy/`, used mostly in iPhone Safari. **Not a PWA** (the owner explicitly declined one). A native iOS wrapper (Capacitor + TestFlight) is the planned next step, so keep platform-specific code isolated.

## Stack
Vite + React + TypeScript, client-only, no backend. Deployed by GitHub Actions to Pages.

## Constraints
- Never hardcode or commit API keys.
- Touch targets ≥ 44pt, safe areas, reduced motion respected.
- Leave room in navigation for a future “Games” section.

## Brand commitments (from the brief)
Dark-first, calm, rich, nocturnal nature (forest, swamp, rain). Premium and tactile, not a template. Restrained color, deliberate type, real hierarchy, a soft living glow on active tiles.
