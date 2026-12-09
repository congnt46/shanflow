// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InAppPlacement } from '@shared/protocol'
import type { State } from './types'
import { browserOnScreen, panelOpen } from './dock-visibility'

export type ToolId = 'details' | 'browser' | 'files' | 'changes' | 'terminal' | 'tasks'

export const TOOL_IDS: readonly ToolId[] = ['details', 'browser', 'files', 'changes', 'terminal', 'tasks']

export interface ToolSlotAdapter {
  show(s: State, placement: InAppPlacement): void
  hide(s: State): void
}

const docked = (s: State, facet: State['panelFacet']): boolean => s.panelFacet === facet && panelOpen(s)

function undock(s: State, facet: State['panelFacet']): void {
  if (docked(s, facet)) s.toggleDockCollapsed()
}

const dockFacet = (facet: State['panelFacet']): ToolSlotAdapter => ({
  show: (s) => s.revealFacet(facet),
  hide: (s) => undock(s, facet)
})

const DEFAULTS: Record<ToolId, ToolSlotAdapter> = {
  details: {
    show: (s, p) => s.setDetailsPlacement(p),
    hide: (s) => {
      s.closeDetails()
      undock(s, 'details')
    }
  },
  browser: {
    show: (s, p) => s.placeBrowser(p),
    hide: (s) => {
      if (browserOnScreen(s)) s.closeBrowser()
    }
  },
  terminal: {
    show: (s, p) => s.setTermAt(p),
    hide: (s) => {
      s.setTermAt(null)
      undock(s, 'terminal')
    }
  },
  files: dockFacet('files'),
  changes: dockFacet('changes'),
  tasks: dockFacet('tasks')
}

const registered: Partial<Record<ToolId, ToolSlotAdapter>> = {}

export function registerToolSlot(tool: ToolId, adapter: ToolSlotAdapter): void {
  registered[tool] = adapter
}

export function toolSlot(tool: ToolId): ToolSlotAdapter {
  return registered[tool] ?? DEFAULTS[tool]
}
