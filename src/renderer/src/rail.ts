// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import { useStore, isDockShownView } from './store'
import { chordAria } from './components/lib/chords'
import { inFolder, runWorktreeOf } from './components/smartrun/runFolder'

export type RailTool = 'details' | 'browser' | 'files' | 'changes' | 'terminal'
export type RailTarget = 'tasks' | RailTool

export const RAIL_ORDER: readonly RailTool[] = ['details', 'browser', 'files', 'changes', 'terminal']

export const RAIL_LABEL: Record<RailTool, string> = {
  details: 'Details',
  browser: 'Browser',
  files: 'Files',
  changes: 'Changes',
  terminal: 'Terminal',
}

type AppState = ReturnType<typeof useStore.getState>

export function activateRail(s: AppState, id: RailTarget): void {
  if (id !== 'details' && s.pressHeldTool(id)) return
  switch (id) {
    case 'tasks':
      s.toggleTasksFacet()
      return
    case 'details':
      s.toggleDetails()
      return
    case 'browser':
      s.toggleBrowser()
      return
    case 'files':
      if (isDockShownView(s.view)) s.toggleFiles()
      else s.openFiles()
      return
    case 'changes':
      s.toggleChanges()
      return
    case 'terminal':
      s.toggleTerminalTool()
      return
  }
}

export function railName(id: RailTool, count?: number, failed?: boolean): string {
  const name = count ? `${RAIL_LABEL[id]} ${count}` : RAIL_LABEL[id]
  return failed ? `${name} · run failed` : name
}

const slotId = (id: RailTool): string => `rail.slot${RAIL_ORDER.indexOf(id) + 1}`

export function railAria(id: RailTool): string | undefined {
  return [chordAria(`rail.${id}`), chordAria(slotId(id))].filter(Boolean).join(' ') || undefined
}

const FLASH_MS = 1100

export function useRailFlash(nonce: number): boolean {
  const [rest] = useState(nonce)
  const [flash, setFlash] = useState(false)
  useEffect(() => {
    if (nonce === rest) return
    setFlash(true)
    const t = setTimeout(() => setFlash(false), FLASH_MS)
    return () => clearTimeout(t)
  }, [nonce, rest])
  return flash
}

export function runFailed(s: AppState): boolean {
  const projectId = s.sessions.find((x) => x.id === s.activeId)?.projectId
  const runs = (projectId && s.smartRuns[projectId]) || []
  return inFolder(runs, runWorktreeOf(s, s.activeId)?.path).some((r) => r.status === 'failed')
}
