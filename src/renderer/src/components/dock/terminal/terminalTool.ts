// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PlacementMode } from '../../lib/placement/mode'

export const TERMINAL_MODES: PlacementMode[] = ['popover', 'float', 'dock', 'bottom', 'full', 'window']

export function focusComposer(): void {
  document.querySelector<HTMLElement>('.composer-wrap [contenteditable="true"]')?.focus()
}
