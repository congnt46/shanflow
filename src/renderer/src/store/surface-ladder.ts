// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { State } from './types'
import { asideOpen } from './aside-selectors'

export type SurfaceId =
  | 'quitSheet'
  | 'scheduleForm'
  | 'worktreeForm'
  | 'smartRunSetup'
  | 'smartRunPopup'
  | 'mcp'
  | 'commandPalette'
  | 'glance'
  | 'review'
  | 'filesFile'
  | 'changesOut'
  | 'filesOut'
  | 'terminalOut'
  | 'terminalBottom'
  | 'detailsOut'
  | 'tasksOut'
  | 'browser'
  | 'magnify'
  | 'settings'
  | 'focusedConv'
  | 'asides'
  | 'agent'

interface SurfaceRung {
  id: SurfaceId
  isOpen(s: State): boolean
  overlay: boolean
  close?(s: State): void
}

const onSide =
  (open: (s: State) => boolean) =>
  (s: State): boolean =>
    !s.sideHidden && open(s)

export const SURFACE_LADDER: readonly SurfaceRung[] = [
  { id: 'quitSheet', isOpen: (s) => s.quitSheet != null, overlay: true },
  { id: 'scheduleForm', isOpen: (s) => s.scheduleForm != null, overlay: true, close: (s) => s.closeScheduleForm() },
  { id: 'worktreeForm', isOpen: (s) => s.wtNaming != null, overlay: true, close: (s) => s.endWorktreeName() },
  { id: 'mcp', isOpen: (s) => s.mcpOpen, overlay: true, close: (s) => s.closeMcp() },
  { id: 'commandPalette', isOpen: (s) => s.commandPalette, overlay: true, close: (s) => s.closeCommandPalette() },
  { id: 'glance', isOpen: (s) => s.glance != null, overlay: true, close: (s) => s.closeGlance() },
  { id: 'review', isOpen: onSide((s) => s.reviewDocked), overlay: false, close: (s) => s.closeReview() },
  { id: 'filesFile', isOpen: onSide((s) => s.filesFile != null && s.filesAt !== 'full'), overlay: false, close: (s) => s.closeFilesFile() },
  { id: 'browser', isOpen: (s) => s.browserFull || s.browserFloat, overlay: false, close: (s) => s.closeBrowser() },
  { id: 'magnify', isOpen: (s) => s.magnify != null, overlay: true, close: (s) => s.closeMagnify() },
  { id: 'settings', isOpen: (s) => s.settingsOpen, overlay: true, close: (s) => s.closeSettings() },
  { id: 'focusedConv', isOpen: (s) => s.focusedPeerId != null, overlay: true, close: (s) => s.closeFocusedConv() },
  { id: 'asides', isOpen: asideOpen, overlay: true, close: (s) => s.toggleAsides() },
  { id: 'agent', isOpen: (s) => s.agentStack.length > 0, overlay: true, close: (s) => s.popAgentTo(s.agentStack.length - 2) },
  { id: 'changesOut', isOpen: (s) => s.reviewFull || s.reviewFloat, overlay: false, close: (s) => s.hideChanges() },
  { id: 'filesOut', isOpen: (s) => s.filesAt != null, overlay: false, close: (s) => s.hideFiles() },
  { id: 'terminalOut', isOpen: (s) => s.termAt === 'float' || s.termAt === 'full', overlay: false, close: (s) => s.closeTerminalTool() },
  { id: 'terminalBottom', isOpen: (s) => s.termBottom && focusIn('.term-bottom'), overlay: false, close: (s) => s.closeTerminalTool() },
  { id: 'detailsOut', isOpen: (s) => s.detailsAt === 'float' || s.detailsAt === 'full', overlay: false, close: (s) => s.dismissTool('details') },
  { id: 'tasksOut', isOpen: (s) => s.tasksAt === 'float', overlay: false, close: (s) => s.closeTasks() },
  { id: 'smartRunSetup', isOpen: onSide((s) => s.newSmartRunFor != null), overlay: true },
  { id: 'smartRunPopup', isOpen: onSide((s) => s.smartRunPopup != null), overlay: true }
]

const focusIn = (sel: string): boolean => document.activeElement?.closest(sel) != null

export function topCmdWSurface(s: State): { id: SurfaceId; close(): void } | null {
  const rung = SURFACE_LADDER.find((r) => r.close && r.isOpen(s))
  return rung ? { id: rung.id, close: () => rung.close!(s) } : null
}

export function cmdWBlocked(s: State): boolean {
  return SURFACE_LADDER.some((r) => !r.close && r.isOpen(s))
}

export function overlayAbove(s: State, below?: SurfaceId): boolean {
  const end = below ? SURFACE_LADDER.findIndex((r) => r.id === below) : SURFACE_LADDER.length
  return SURFACE_LADDER.slice(0, end).some((r) => r.overlay && r.isOpen(s))
}
