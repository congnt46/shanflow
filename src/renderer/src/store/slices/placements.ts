// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InAppPlacement } from '@shared/protocol'
import { trace } from '../../components/lib/trace'
import { TOOL_IDS, toolSlot, type ToolId } from '../tool-slot'
import { panelOpen } from '../dock-visibility'
import type { Slice } from './kit'

const log = trace('store')

const KEY = 'toolPlacements'
const IN_APP: readonly InAppPlacement[] = ['float', 'dock', 'full']

export type ToolPlacement = InAppPlacement | 'bottom'
export type ToolPlacements = { [T in ToolId]: T extends 'terminal' ? ToolPlacement : InAppPlacement }

const FIRST_PLACEMENT: Partial<Record<ToolId, InAppPlacement>> = { files: 'full', changes: 'full' }

export function readPlacements(): ToolPlacements {
  let saved: Partial<Record<string, unknown>> = {}
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<string, unknown>>
  } catch {
    saved = {}
  }
  const out = {} as Record<ToolId, ToolPlacement>
  for (const t of TOOL_IDS) {
    const p = saved[t]
    out[t] = IN_APP.includes(p as InAppPlacement) || (t === 'terminal' && p === 'bottom') ? (p as ToolPlacement) : (FIRST_PLACEMENT[t] ?? 'dock')
  }
  return out as ToolPlacements
}

export interface PlacementsSlice {
  placements: ToolPlacements
  sideTool: ToolId | null
  rememberPlacement(tool: ToolId, placement: ToolPlacement): void
  summonTool(tool: ToolId, placement?: ToolPlacement): void
  dismissTool(tool: ToolId): void
}

export const createPlacementsSlice: Slice<PlacementsSlice> = (set, get) => ({
  placements: readPlacements(),
  sideTool: null,

  rememberPlacement: (tool, placement) => {
    if (get().placements[tool] === placement) return
    const placements = { ...get().placements, [tool]: placement }
    localStorage.setItem(KEY, JSON.stringify(placements))
    set({ placements })
  },
  summonTool: (tool, placement) => {
    const s = get()
    const at: ToolPlacement = placement ?? s.placements[tool]
    log('summonTool', { tool, at, replaces: s.sideTool })
    if (at === 'bottom') {
      if (s.sideTool === tool) s.dismissTool(tool)
      get().showTermBottom()
      return get().rememberPlacement(tool, at)
    }
    if (s.sideTool && s.sideTool !== tool) toolSlot(s.sideTool).hide(s)
    if (at === 'float' && panelOpen(get())) get().toggleDockCollapsed()
    toolSlot(tool).show(get(), at)
    set({ sideTool: tool })
    get().rememberPlacement(tool, at)
  },
  dismissTool: (tool) => {
    toolSlot(tool).hide(get())
    if (get().sideTool === tool) set({ sideTool: null })
  }
})
