// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { asWorkspaceId, type QuitFacts } from '@shared/protocol'
import { MAGNIFY_SIZES, type PanelFacet, type SettingsTab } from '../types'
import { panelOpen, reviewDockShown } from '../helpers'
import { filesGiveWay } from './files-place'
import { cmdWBlocked, topCmdWSurface } from '../surface-ladder'
import { trace } from '../../components/lib/trace'
import { chordLabel } from '../../components/lib/chords'
import { runCommand } from '../../shortcuts/router'
import type { EventHandlers, Slice, StoreGet, StoreSet } from './kit'

const api = window.api
const log = trace('store')

export type PaletteScope = 'all' | 'sessions' | 'actions' | 'files'

export type McpInitial =
  | { mode: 'add' | 'catalog' | 'edit'; name?: string }
  | { mode: 'roster'; sessionId?: string; focus?: string }

export interface Magnified {
  sessionId: string
  who: 'user' | 'assistant' | 'aside'
  text: string
  id?: string | undefined
}

interface ProjectDockPrefs {
  collapsed?: boolean
  facet?: PanelFacet
  width?: number
}

function readDockPrefs(projectId: string): ProjectDockPrefs {
  try {
    const prefs = JSON.parse(localStorage.getItem(`dockState.${projectId}`) ?? '{}') as ProjectDockPrefs
    if (['agents', 'messages', 'plan'].includes(prefs.facet as string)) delete prefs.facet
    return prefs
  } catch {
    return {}
  }
}

function writeDockPrefs(projectId: string | undefined, patch: ProjectDockPrefs): void {
  if (!projectId) return
  localStorage.setItem(`dockState.${projectId}`, JSON.stringify({ ...readDockPrefs(projectId), ...patch }))
}

export interface ShellSlice {
  sidebarOpen: boolean
  panelFacet: PanelFacet
  dockCollapsed: boolean
  magnify: Magnified | null
  magnifySizeIdx: number
  settingsOpen: boolean
  settingsTab: SettingsTab | null
  settingsRequest: number
  commandPalette: boolean
  paletteScope: PaletteScope
  msgList: boolean
  hint: string | null
  escStopFor: string | null
  mcpOpen: boolean
  mcpInitial: McpInitial | null
  quitSheet: QuitFacts | null

  toggleSidebar(): void
  setPanelFacet(f: PanelFacet): void
  showFacet(f: PanelFacet): void
  revealFacet(f: PanelFacet): void
  toggleDockCollapsed(): void
  applyProjectDockPrefs(projectId: string): void
  saveDockWidth(width: number): void
  openMagnify(m: Magnified): void
  closeMagnify(): void
  stepMagnify(delta: number): void
  openSettings(tab?: SettingsTab): void
  closeSettings(): void
  openCommandPalette(scope?: PaletteScope): void
  closeCommandPalette(): void
  setPaletteScope(scope: PaletteScope): void
  setMsgList(open: boolean): void
  openMcp(initial?: McpInitial): void
  closeMcp(): void
  closeTopSurface(): void
  flashHint(hint: string, ms: number): void
  armEscStop(sessionId: string): void
  disarmEscStop(): void
  confirmQuit(action: 'quit' | 'compact-then-quit'): void
  dismissQuitSheet(): void
}

function activeProjectId(get: () => { sessions: { id: string; projectId: string }[]; activeId: string | null }): string | undefined {
  const s = get()
  return s.sessions.find((x) => x.id === s.activeId)?.projectId
}

const ESC_STOP_MS = 2000
let escStopTimer: ReturnType<typeof setTimeout> | undefined

function hintAndEscStop(set: StoreSet, get: StoreGet): Pick<ShellSlice, 'flashHint' | 'armEscStop' | 'disarmEscStop'> {
  return {
    flashHint: (hint, ms) => {
      set({ hint })
      setTimeout(() => {
        if (get().hint === hint) set({ hint: null })
      }, ms)
    },
    armEscStop: (sessionId) => {
      clearTimeout(escStopTimer)
      set({ escStopFor: sessionId })
      escStopTimer = setTimeout(() => get().disarmEscStop(), ESC_STOP_MS)
    },
    disarmEscStop: () => {
      clearTimeout(escStopTimer)
      if (get().escStopFor !== null) set({ escStopFor: null })
    }
  }
}

export const createShellSlice: Slice<ShellSlice> = (set, get) => ({
  sidebarOpen: localStorage.getItem('sidebarOpen') !== 'false',
  panelFacet: 'changes',
  dockCollapsed: localStorage.getItem('dockCollapsed') === 'true',
  magnify: null,
  magnifySizeIdx: 1,
  settingsOpen: false,
  settingsTab: null,
  settingsRequest: 0,
  commandPalette: false,
  paletteScope: 'all',
  msgList: false,
  hint: null,
  escStopFor: null,
  mcpOpen: false,
  mcpInitial: null,
  quitSheet: null,

  toggleSidebar: () =>
    set((s) => {
      const sidebarOpen = !s.sidebarOpen
      localStorage.setItem('sidebarOpen', String(sidebarOpen))
      return { sidebarOpen }
    }),
  setPanelFacet: (panelFacet) => {
    writeDockPrefs(activeProjectId(get), { facet: panelFacet })
    const s = get()
    s.showSide()
    set({
      panelFacet,
      ...(panelFacet !== 'files' ? filesGiveWay(s) : {}),
      ...(reviewDockShown(s) ? { reviewDocked: false } : {}),
      ...(panelFacet !== 'changes' ? { reviewFull: false, reviewFloat: false } : {}),
      ...(s.browserFull && panelFacet !== 'browser' ? { browserFull: false } : {}),
      ...(s.termAt === 'full' && panelFacet !== 'terminal' ? { termAt: null } : {}),
      ...(s.detailsAt === 'full' && panelFacet !== 'details' ? { detailsAt: null } : {})
    })
  },
  showFacet: (id) => {
    const s = get()
    if (id === 'changes') return s.toggleChanges()
    if (id === 'files') return s.toggleFiles()
    s.showSide()
    const wasOpen = s.panelFacet === id && panelOpen(s) && !reviewDockShown(s)
    log('showFacet', { facet: id, wasOpen })
    if (wasOpen) s.toggleDockCollapsed()
    else s.revealFacet(id)
  },
  revealFacet: (id) => {
    const s = get()
    s.setPanelFacet(id)
    if (s.dockCollapsed) s.toggleDockCollapsed()
  },
  toggleDockCollapsed: () =>
    set((s) => {
      const dockCollapsed = !s.dockCollapsed
      localStorage.setItem('dockCollapsed', String(dockCollapsed))
      writeDockPrefs(activeProjectId(get), { collapsed: dockCollapsed })
      return { dockCollapsed }
    }),

  applyProjectDockPrefs: (projectId) => {
    const prefs = readDockPrefs(projectId)
    if (prefs.width && prefs.width > 0)
      document.documentElement.style.setProperty('--panel-w', `${prefs.width}px`)
    const patch: Partial<ShellSlice> = {}
    if (prefs.collapsed !== undefined) patch.dockCollapsed = prefs.collapsed
    if (prefs.facet !== undefined && !get().reviewFull) patch.panelFacet = prefs.facet
    if (Object.keys(patch).length) set(patch)
  },

  saveDockWidth: (width) => {
    if (!width) return
    localStorage.setItem('panelWidth', `${width}px`)
    writeDockPrefs(activeProjectId(get), { width })
  },

  openMagnify: (m) => set({ magnify: m }),
  closeMagnify: () => set({ magnify: null }),
  stepMagnify: (delta) =>
    set((s) => ({
      magnifySizeIdx: Math.max(0, Math.min(MAGNIFY_SIZES.length - 1, s.magnifySizeIdx + delta))
    })),

  openSettings: (tab) => set((s) => ({ settingsOpen: true, settingsTab: tab ?? null, settingsRequest: s.settingsRequest + 1 })),
  closeSettings: () => set({ settingsOpen: false }),

  openCommandPalette: (scope = 'all') => {
    const pid = get().sessions.find((x) => x.id === get().activeId)?.projectId ?? get().selectedProjectId
    if (pid) get().hydrateRecentFiles(pid)
    set({ commandPalette: true, paletteScope: scope })
  },
  closeCommandPalette: () => set({ commandPalette: false }),
  setPaletteScope: (paletteScope) => set({ paletteScope }),
  setMsgList: (msgList) => set({ msgList }),

  openMcp: (initial) => set({ settingsOpen: false, mcpOpen: true, mcpInitial: initial ?? null }),
  closeMcp: () => set({ mcpOpen: false, mcpInitial: null }),

  closeTopSurface() {
    const s = get()
    if (cmdWBlocked(s)) return log('chord', { chord: '⌘W', action: 'blocked' })
    const top = topCmdWSurface(s)
    if (top) {
      log('chord', { chord: '⌘W', action: 'closeSurface', surface: top.id })
      return top.close()
    }
    if (panelOpen(s) && s.view === 'session') {
      log('chord', { chord: '⌘W', action: 'closeSurface', surface: 'panel' })
      return s.toggleDockCollapsed()
    }
    if (s.termBottom && s.view === 'session') {
      log('chord', { chord: '⌘W', action: 'closeSurface', surface: 'terminalBottom' })
      return s.closeTerminalTool()
    }
    log('chord', { chord: '⌘W', action: 'noSurface' })
    if (!localStorage.getItem('cmdWHintShown')) {
      localStorage.setItem('cmdWHintShown', '1')
      s.flashHint(`${chordLabel('close')} closes panels. Quit is ${chordLabel('quit')}.`, 4000)
    }
  },

  ...hintAndEscStop(set, get),

  confirmQuit: (action) => {
    log('confirmQuit', { action })
    set({ quitSheet: null })
    api.confirmQuit(action).catch(() => {})
  },
  dismissQuitSheet: () => {
    set({ quitSheet: null, updateRestarting: false })
    api.dismissQuit().catch(() => {})
  }
})

export const shellEvents: EventHandlers<'quit.sheet' | 'settings.open' | 'menu.command'> = {
  'quit.sheet': (set, _get, e) => {
    set({ quitSheet: e.facts })
  },
  'settings.open': (_set, get, e) => {
    get().openSettings(e.tab)
  },
  'menu.command': (_set, get, e) => {
    if (e.workspaceId) get().switchWorkspace(asWorkspaceId(e.workspaceId))
    else runCommand(e.id)
  }
}
