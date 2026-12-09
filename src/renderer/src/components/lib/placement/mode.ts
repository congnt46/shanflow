// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export type PlacementMode = 'popover' | 'float' | 'dock' | 'bottom' | 'full' | 'window'

export type InWindowPlacement = Exclude<PlacementMode, 'window'>

export const PLACEMENT_LABEL: Record<PlacementMode, string> = {
  popover: 'Popover',
  float: 'Float',
  dock: 'Dock',
  bottom: 'Bottom',
  full: 'Full',
  window: 'Window'
}

export const LADDER_ORDER: readonly PlacementMode[] = ['popover', 'float', 'dock', 'bottom', 'full', 'window']

export const PANEL_FLOOR_PX = 300
export const THREAD_MIN_PX = 480
export const FLOAT_STRIP_PX = 120
