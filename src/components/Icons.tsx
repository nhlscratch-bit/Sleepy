import {
  Cat,
  CloudLightning,
  CloudRain,
  Footprints,
  LampCeiling,
  Sailboat,
  Sparkles,
  Trees,
} from 'lucide-react';
import type { SVGProps } from 'react';
import type { IconName } from '../audio/catalog';

type P = SVGProps<SVGSVGElement> & { size?: number };

/** Authored glyphs drawn on lucide's 24px grid, same stroke and caps. */
function Glyph({ size = 22, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const OwlIcon = (p: P) => (
  <Glyph {...p}>
    <path d="M6.5 9C6.5 6.5 9 5 12 5s5.5 1.5 5.5 4v4.5a5.5 5.5 0 0 1-11 0Z" />
    <path d="M7.2 6.3 6.2 3.6 9 5.2M16.8 6.3l1-2.7L15 5.2" />
    <circle cx="9.7" cy="10" r="1.5" />
    <circle cx="14.3" cy="10" r="1.5" />
    <path d="m11.2 12.6.8 1.2.8-1.2" />
    <path d="M4 20.5h16" />
  </Glyph>
);

export const SnakeIcon = (p: P) => (
  <Glyph {...p}>
    <path d="M10.5 7.5h3a3.25 3.25 0 0 1 0 6.5h-5a3.25 3.25 0 0 0 0 6.5H20" />
    <ellipse cx="8.5" cy="7.5" rx="2.2" ry="1.9" />
    <path d="M6.3 7.5H4.2m0 0-1.2-1m1.2 1-1.2 1" />
  </Glyph>
);

export const RattleIcon = (p: P) => (
  <Glyph {...p}>
    <ellipse cx="12" cy="5.6" rx="2.6" ry="1.9" />
    <ellipse cx="12" cy="10.1" rx="3.3" ry="2.3" />
    <ellipse cx="12" cy="15.1" rx="4" ry="2.6" />
    <path d="M12 17.7V21M5.5 6.5 3.8 6M18.5 6.5l1.7-.5M5 10.5H3.2M19 10.5h1.8" />
  </Glyph>
);

export const HouseboatIcon = (p: P) => (
  <Glyph {...p}>
    <path d="M3 16.5h18l-2.2 3.5H5.2Z" />
    <path d="M6.5 16.5v-4.8h11v4.8" />
    <path d="m5 11.7 7-3.9 7 3.9" />
    <path d="M10 14h4M8 2.8v1.6M12 2v1.6M16 2.8v1.6" />
  </Glyph>
);

export const SwampIcon = (p: P) => (
  <Glyph {...p}>
    <path d="M8 18.5V9.5" />
    <rect x="6.8" y="4" width="2.4" height="6" rx="1.2" />
    <path d="M13 18.5V12" />
    <rect x="11.8" y="7.5" width="2.4" height="5" rx="1.2" />
    <path d="M16.5 18.5c.2-3.6 1.5-6 3.5-7.8M5 18.5C4.8 16 4 14.6 3 13.6" />
    <path d="M2.5 21c1.6 0 1.6-.9 3.2-.9s1.6.9 3.2.9 1.6-.9 3.1-.9 1.6.9 3.2.9 1.6-.9 3.2-.9 1.6.9 3.1.9" />
  </Glyph>
);

export const MoonIcon = (p: P) => (
  <Glyph {...p}>
    <path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1Z" />
  </Glyph>
);

export function SoundIcon({ name, size = 22 }: { name: IconName; size?: number }) {
  const lucide = { size, strokeWidth: 1.75, 'aria-hidden': true } as const;
  switch (name) {
    case 'trees':
      return <Trees {...lucide} />;
    case 'rain':
      return <CloudRain {...lucide} />;
    case 'swamp':
      return <SwampIcon size={size} />;
    case 'houseboat':
      return <HouseboatIcon size={size} />;
    case 'waves':
      return <Sailboat {...lucide} />;
    case 'reptile':
      return <LampCeiling {...lucide} />;
    case 'thunder':
      return <CloudLightning {...lucide} />;
    case 'owl':
      return <OwlIcon size={size} />;
    case 'hiss':
      return <SnakeIcon size={size} />;
    case 'rattle':
      return <RattleIcon size={size} />;
    case 'roar':
      return <Cat {...lucide} />;
    case 'footsteps':
      return <Footprints {...lucide} />;
    default:
      return <Sparkles {...lucide} />;
  }
}
