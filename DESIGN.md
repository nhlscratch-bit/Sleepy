# Sleepy design system: "bayou before dawn"

**Scene:** one tired person in a blacked-out bedroom in the morning, after a 12-hour night shift. That's why the app is dark: low light, low glare, nothing bright until something plays.

## Color (OKLCH, `src/styles/app.css`)
- Ground: swamp-ink green-black `oklch(0.155 0.017 172)`. Raised surfaces step up in lightness at the same hue.
- Text: moonlit paper `oklch(0.94 0.017 92)`. Secondary text is tinted lichen green, never neutral grey.
- Action: lantern amber `oklch(0.83 0.115 78)`. It's used only for primary actions and the current selection.
- Every sound owns a hue (`hue` in the catalog). A tile shows its hue only while it plays, and the room's ambient wash takes on the hues of what's playing.

## Type
- Display: Bricolage Grotesque Variable, self-hosted, for titles, section heads and scene names, with tight -0.02em tracking.
- UI: the system stack (SF Pro on iPhone), with tabular numerals for times and percentages.

## Signature
The **living glow**: each active tile has a soft light underneath that breathes with that layer's real audio level, read from a per-layer AnalyserNode with fast attack and slow release. Thunder blooms; rain stays steady. Under reduced motion the glow holds still.

## Motion
Custom ease-out `cubic-bezier(0.23,1,0.32,1)`. Presses scale to 0.97–0.98, sheets use vaul's drawer curve, and screen entry is a single 260 ms fade-rise. Nothing staggers, and reduced motion keeps only the fades.

## Components
Sound tiles (18 px radius), segmented control with a sliding thumb, range sliders with a 24 px moon thumb, iOS-style switches tinted per layer, bottom sheets (vaul), a glass tab bar and mini player (blur used only where content scrolls beneath). All touch targets are at least 44 px.
