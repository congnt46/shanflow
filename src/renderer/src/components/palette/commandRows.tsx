// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isolatedIn, type Session } from '@shared/protocol'
import { shortcut } from '@shared/shortcuts/registry'
import type { useStore } from '../../store'
import type { PaletteScope } from '../../store/slices/shell'
import type { RosterGlyph } from '../lib/presence'
import { stepZoom } from '../../fontScale'
import { activateRail, type RailTarget } from '../../rail'
import { DetailsGlyph, FilesGlyph, GlobeGlyph, TerminalToolGlyph } from '../icons'
import { chordLabel } from '../lib/chords'
import { openRecent } from '../titlebar/recent-roster'
import { inListedWorktree } from '../../store/session-sort'
import { contextReadout } from '../titlebar/context-readout'
import { sessionEngineOf } from '../../store/context-window'
import { remoteOffered } from '../../store/remote-status'
import { turnRunning } from '../../store/session-status'
import { MOVE_HELD, moveHeldBy, moveHeldTip } from '../../store/worktree-move'
import { lastSession, renameActive } from '../../session-nav'
import { stepPlace } from '../../place-nav'
import { askToPush } from '../../shortcuts/menu-bindings'
import { openGroupMenu } from '../sidebar/openGroupMenu'
import { openWorkflow } from '../composer/app-commands'
import { focusedProject } from '../../store/slices/project-focus'
import { PaletteIcon, type PaletteIconName } from './icons'
import type { Searchable } from './match'

type AppState = ReturnType<typeof useStore.getState>

export interface Row extends Searchable {
  id: string
  icon?: React.ReactNode
  glyph?: RosterGlyph
  key?: string
  tip?: string | undefined
  path?: string | undefined
  nameClass?: string | undefined
  scope?: PaletteScope
  held?: boolean
  run: () => void
}

interface Extra {
  icon?: PaletteIconName | React.ReactNode
  words?: readonly string[]
  also?: string | undefined
}

const iconOf = (icon: Extra['icon']): React.ReactNode =>
  typeof icon === 'string' ? <PaletteIcon name={icon as PaletteIconName} /> : icon

function row(id: string, label: string, run: () => void, extra: Extra = {}): Row {
  return { id, label, run, icon: iconOf(extra.icon), words: extra.words, also: extra.also }
}

function command(id: string, label: string, run: () => void, extra: Extra = {}): Row {
  const words = [...(extra.words ?? []), ...(shortcut(id)?.synonyms ?? [])]
  const key = chordLabel(id)
  return { ...row(id, label, run, { ...extra, words: [...new Set(words)] }), ...(key ? { key } : {}) }
}

const inSession = (s: AppState): boolean => s.view === 'session' && !!s.activeId

function zoomTo(s: AppState, dir: 1 | -1 | 0): void {
  s.setAppFontScale(stepZoom(s.appFontScale, dir))
}

function schedulePromptHere(s: AppState): void {
  const session = s.sessions.find((x) => x.id === s.activeId)
  if (!session) return
  s.openScheduleForm({ target: { kind: 'session', sessionId: session.id }, projectId: session.projectId })
}

function newSmartRun(s: AppState): void {
  const pid =
    s.sessions.find((x) => x.id === s.activeId)?.projectId ??
    focusedProject(s) ??
    s.selectedProjectId ??
    s.projects.find((p) => p.workspaceId === s.activeWorkspaceId)?.id
  if (!pid) return void s.addProject()
  s.openNewSmartRun(pid)
}

export function openActions(s: AppState): Row[] {
  return [
    command('shortcuts', 'Keyboard shortcuts', () => s.openSettings('shortcuts'), { icon: 'keys', words: ['keys', 'keymap', 'hotkeys'] }),
    command('scheduled', 'Scheduled', () => s.openSchedules(), { icon: 'scheduled', words: ['tasks', 'repeats', 'cron'] }),
    command('insights', 'Insights', () => s.openDashboard(), { icon: 'insights', words: ['usage', 'savings', 'cost', 'tokens'] }),
    row('new-smart-run', 'New smart run', () => newSmartRun(s), { icon: 'plus', words: ['smart run', 'run', 'script', 'dev server'] })
  ]
}

export function hereActions(s: AppState): Row[] {
  const session = inSession(s) ? s.sessions.find((x) => x.id === s.activeId) : undefined
  if (!session) return []
  const id = session.id
  const usage = s.usage[id]
  const used = usage
    ? Math.round(contextReadout(usage, s.effectiveOptions(id).autoCompactCeiling, sessionEngineOf(s, id)).pct)
    : null
  const review = isolatedIn(session)
    ? command('rail.changes', 'Review & integrate this branch', () => activateRail(s, 'changes'), {
        icon: 'branch',
        words: ['merge', 'changes', 'diff']
      })
    : command('rail.changes', 'Review changes', () => activateRail(s, 'changes'), { icon: 'review', words: ['changes', 'diff'] })
  const project = s.projects.find((p) => p.id === session.projectId)
  return [
    review,
    row('compact', 'Compact context', () => void s.compact(id), { icon: 'compact', also: used == null ? undefined : `${used}% used` }),
    command('rename', 'Rename session', () => renameActive(s), { icon: 'rename' }),
    ...(session.parentId || inListedWorktree(s, session)
      ? []
      : [row('move-group', 'Move to group…', () => openGroupMenu(s), { icon: 'move', words: ['group'] })]),
    ...(session.parentId || session.worktree || session.enteredWorktree ? [] : [moveToWorktreeRow(s, session)]),
    row('new-worktree', 'New worktree', () => s.startWorktreeName(session.projectId), { icon: 'plus', also: project?.name, words: ['isolated', 'branch'] }),
    row('delete', 'Delete session', () => void s.deleteSession(id), { icon: 'del', words: ['remove'] })
  ]
}

function moveToWorktreeRow(s: AppState, session: Session): Row {
  const held = moveHeldBy(s, session.projectId)
  const r = row('move-worktree', 'Move to new worktree…', () => s.startMoveToWorktree(session.id), {
    icon: 'branch',
    also: held ? MOVE_HELD.toLowerCase() : undefined,
    words: ['worktree', 'isolate', 'branch']
  })
  return held ? { ...r, held: true, tip: moveHeldTip(held, session.id) } : r
}

const rail = (s: AppState, id: RailTarget, label: string, icon: React.ReactNode): Row =>
  command(`rail.${id}`, label, () => (id === 'browser' ? s.focusBrowserAddress() : activateRail(s, id)), { icon })

function goRows(s: AppState): Row[] {
  const projectId = s.sessions.find((x) => x.id === s.activeId)?.projectId ?? s.selectedProjectId
  return [
    command('newSession', 'New session', () => s.openNew(), {
      icon: 'plus',
      also: s.projects.find((p) => p.id === projectId)?.name,
      words: ['create', 'start']
    }),
    { ...command('quickOpen', 'Open file…', () => s.openCommandPalette('files'), { icon: 'file', words: ['quick open', 'go to file'] }), scope: 'files' },
    command('settings', 'Settings', () => s.openSettings(), { icon: 'settings', words: ['options'] }),
    command('recent', 'Recent sessions', () => openRecent(s.lastSessionId), { icon: 'recent', words: ['roster'] }),
    command('searchAll', 'Search all sessions', () => s.openSearch(), { icon: 'search', words: ['find', 'transcripts', 'messages'] }),
    command('session.prev', 'Previous session', () => stepPlace(s, -1, true), { icon: 'prev' }),
    command('session.next', 'Next session', () => stepPlace(s, 1, true), { icon: 'next' }),
    command('session.last', 'Last session', () => lastSession(s), { icon: 'last', words: ['toggle', 'previous', 'back', 'switch'] }),
    command('rail.files', 'Browse files', () => (inSession(s) ? s.showFiles() : s.openFiles()), { icon: <FilesGlyph />, words: ['project tree'] })
  ]
}

function panelRows(s: AppState): Row[] {
  if (!inSession(s)) return []
  return [
    rail(s, 'details', 'Details', <DetailsGlyph />),
    rail(s, 'browser', 'Browser', <GlobeGlyph />),
    rail(s, 'terminal', 'Terminal', <TerminalToolGlyph />),
    command('terminalBottom', 'Terminal: Bottom', () => s.placeTerminal('bottom'), { icon: <TerminalToolGlyph />, words: ['panel', 'under'] }),
    rail(s, 'tasks', 'Background tasks', null),
    command('workflow', 'Current workflow', () => openWorkflow(s, s.activeId!)),
    command('sidePanel', 'Side panel', () => s.pressSideToggle(), { words: ['show', 'hide'] }),
    command('asides', 'Side chats', () => s.toggleAsides(), { words: ['side questions'] }),
    command('messages', 'Messages', () => s.setMsgList(true), { words: ['conversations'] })
  ]
}

function sessionRows(s: AppState): Row[] {
  const id = s.activeId
  const hasChanges = !!(id && s.changes[id]?.files.length)
  const running = turnRunning(s, id)
  const session = inSession(s) ? s.sessions.find((x) => x.id === id) : undefined
  const worktree = session?.worktree
  return [
    ...(s.view === 'session' || s.view === 'new' ? [command('attach', 'Attach files…', () => s.requestComposer('attach'))] : []),
    ...(hasChanges ? [command('reviewWindow', 'Review changes in a window', () => void s.openReviewWindow())] : []),
    ...(session ? [command('push', 'Push…', () => void askToPush(s))] : []),
    ...(id && worktree ? [command('branchDiff', 'Read the branch diff', () => s.openReviewScoped(id, worktree.base), { also: worktree.base })] : []),
    ...(id && running ? [command('stop', 'Stop the agent', () => void s.interrupt(id), { words: ['interrupt'] })] : []),
    ...(session ? [row('schedule-here', 'Schedule a prompt in this session…', () => schedulePromptHere(s))] : []),
    ...(session && remoteOffered(s, session) ? [row('remote', 'Remote control', () => s.openRemoteControl(), { words: ['phone'] })] : [])
  ]
}

function viewRows(s: AppState): Row[] {
  const compact = s.density === 'compact'
  return [
    command('sidebar', 'Toggle sidebar', () => s.toggleSidebar()),
    command('zoomIn', 'Zoom in', () => zoomTo(s, 1)),
    command('zoomOut', 'Zoom out', () => zoomTo(s, -1)),
    command('zoomReset', 'Actual size', () => zoomTo(s, 0)),
    ...(s.turnNotices.length ? [command('clearNotices', 'Clear notifications', () => s.clearTurnNotices())] : []),
    row('theme', 'Switch light / dark', () => s.toggleTheme(), { words: ['theme'] }),
    row('density', compact ? 'Density: comfortable' : 'Density: compact', () => s.setDensity(compact ? 'comfortable' : 'compact'))
  ]
}

function settingsRows(s: AppState): Row[] {
  return [
    row('set-claude', 'Settings · Claude', () => s.openSettings('claude')),
    row('set-perms', 'Settings · Permissions', () => s.openSettings('permissions')),
    row('set-mcp', 'MCP servers', () => s.openMcp())
  ]
}

export function moreActions(s: AppState): Row[] {
  return [...goRows(s), ...panelRows(s), ...sessionRows(s), ...viewRows(s), ...settingsRows(s)]
}
