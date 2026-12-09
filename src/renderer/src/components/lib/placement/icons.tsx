// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PlacementMode } from './mode'

const SVG = { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export const PLACEMENT_ICON: Record<PlacementMode, React.JSX.Element> = {
  popover: (
    <svg {...SVG}>
      <rect x="3" y="3" width="10" height="7" rx="1.5" />
      <path d="M6.5 10L8 12.5 9.5 10" />
    </svg>
  ),
  float: (
    <svg {...SVG}>
      <rect x="4" y="2.5" width="9" height="9" rx="1.5" />
      <path d="M3 6.5V13a1 1 0 0 0 1 1h6.5" />
    </svg>
  ),
  dock: (
    <svg {...SVG}>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M10 3v10" />
    </svg>
  ),
  bottom: (
    <svg {...SVG}>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M2 9.5h12" />
    </svg>
  ),
  full: (
    <svg {...SVG}>
      <path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4" />
    </svg>
  ),
  window: (
    <svg {...SVG}>
      <path d="M12.5 9v3.5a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1H7" />
      <path d="M9.5 2.5h4v4M13.5 2.5L8 8" />
    </svg>
  )
}

export const WINDOW_GLYPH = PLACEMENT_ICON.window
