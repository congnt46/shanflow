// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import type { PlacementMode } from '../lib/placement/mode'

export function usePlaceChanges(file: string | null): (m: PlacementMode) => void {
  const placeChanges = useStore((s) => s.placeChanges)
  const openReviewWindow = useStore((s) => s.openReviewWindow)
  return (m) => {
    if (m === 'window') void openReviewWindow()
    else if (m !== 'popover' && m !== 'bottom') placeChanges(m, file)
  }
}

export function useCloseChanges(): () => void {
  const hideChanges = useStore((s) => s.hideChanges)
  const leaveTm = useStore((s) => s.leaveTm)
  const tmOn = useStore((s) => s.tmOn)
  return () => {
    if (tmOn) leaveTm()
    hideChanges()
  }
}
