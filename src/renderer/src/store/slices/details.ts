// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PlacementMode } from '../../components/lib/placement/mode'
import type { Slice } from './kit'

export type DetailsOverlay = 'popover' | 'float' | 'full'

export interface DetailsSlice {
  detailsAt: DetailsOverlay | null
  setDetailsPlacement(m: PlacementMode): void
  toggleDetails(): void
  closeDetails(): void
  remoteFocus: boolean
  openRemoteControl(): void
  remoteFocused(): void
}

export const createDetailsSlice: Slice<DetailsSlice> = (set, get) => ({
  detailsAt: null,
  setDetailsPlacement: (m) => {
    const s = get()
    if (m === 'window' || m === 'bottom') return
    if (m === 'dock') {
      set({ detailsAt: null })
      return s.revealFacet('details')
    }
    if (s.panelFacet === 'details' && !s.dockCollapsed) s.toggleDockCollapsed()
    set({ detailsAt: m })
  },
  toggleDetails: () => {
    const s = get()
    if (s.detailsAt) set({ detailsAt: null })
    else s.showFacet('details')
  },
  closeDetails: () => set({ detailsAt: null }),
  remoteFocus: false,
  openRemoteControl: () => {
    if (!get().detailsAt) get().revealFacet('details')
    set({ remoteFocus: true })
  },
  remoteFocused: () => set({ remoteFocus: false })
})
