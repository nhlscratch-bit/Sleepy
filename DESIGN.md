# Sleepy design system

**Scene:** one tired person in a blacked-out bedroom after a 12-hour night shift. The app is black, quiet and legible, and colour only means something.

## Palette (owner-chosen)
| Role | Colour | Used for |
| --- | --- | --- |
| Black | `#0A0B0C`, surfaces `#131517` / `#1B1E21` / `#262A2E` | Ground, tiles, cards |
| Cream | `#F2EAD8` | Primary text, primary buttons, play button, master fill |
| Silver | `#C3C8CE` / `#8F969D` / `#687077` | Secondary and tertiary text, icons, metal knobs |
| Kelly green | `#4CBB17` | The single "on / playing" accent: switches, lit tiles, living glow, live dot |
| Powder blue | `#A8CCE8` | Sleep and time only: the timer ring, timer value, selected timer, focus ring |

## Type
- **Titles and numerals:** SF Pro Rounded (`ui-rounded`), falling back to Nunito off Apple devices.
- **Body:** SF Pro.
- **Dynamic Type:** sizes are in rem off `-apple-system-body`, so text follows the iPhone's text-size setting.

## Shape rule
Actions and chips are pills, tiles and cards are 20, inputs and icon chips are 12, and sheets are 28 at the top.

## Signature moments
- **Sleep-timer ring** around the play button: it empties in powder blue as the timer runs, and its track turns green while playing.
- **Living glow** under lit tiles: it breathes with each layer's real audio level (fast attack, slow release) and is static under Reduce Motion.

## Motion (gated by frequency)
- **Tabs:** no animation, ever.
- **Presses:** scale 0.94–0.98 over 140–150 ms with `cubic-bezier(0.23,1,0.32,1)`.
- **Sheets:** vaul. **Toasts:** sonner.
- **Rare moments only:** a generated sound's waveform reveals left to right over 700 ms, and a newly created sound's tile arrives with `@starting-style` (scale 0.96 plus a fade).
- **Reduce Motion:** keeps the fades and drops the movement.
