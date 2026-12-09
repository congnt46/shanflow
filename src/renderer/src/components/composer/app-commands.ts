// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ENGINES, ENGINE_IDS, enginesWith } from '@shared/engines'
import type { AgentEngine, ModelId, SlashCommand, SupportedModel, ThinkingMode } from '@shared/protocol'
import { useStore } from '../../store'
import type { DocSeg, SettingsTab } from '../../store/types'
import { runCommand } from '../../shortcuts/router'
import { openPlanBox } from '../sidebar/EngineUsageBox'
import { listedModel } from '../lib/model-label'
import { THEMES } from '../settings/options'
import { copyText } from '../lib/clipboard'
import { assistantText } from '../thread/blocks'
import { subAgentParentId } from '../thread/units'
import { changesShownAt } from '../../store/slices/changes-place'
import { activeRemoteOffered } from '../../store/remote-status'
import { availableRungs } from './effort-rungs'
import { CLI_SCREEN_COMMANDS } from './cli-screen-commands'
import { fastOffered, toggleFast } from './fast-mode'
import { engineModels, optionPatch, pillModel, upSwitchBurns } from './engine-models'
import { rankByRelevance } from './mention'
import type { SlashRow } from './MenuPopover'
import { applyOption } from './useOptionCascade'

type AppState = ReturnType<typeof useStore.getState>

export interface AppCommandCtx {
  s: AppState
  engine: AgentEngine
  sessionId: string | null
}

export interface AppCommand {
  name: string
  aliases?: string[]
  description: string
  argumentHint?: string
  example?: string
  engines: readonly AgentEngine[]
  newView: boolean
  when?: (s: AppState) => boolean
  run?: (ctx: AppCommandCtx, arg: string) => void
  argToEngine?: readonly AgentEngine[]
}

const ALL: readonly AgentEngine[] = ENGINE_IDS
const CLAUDE: readonly AgentEngine[] = ['claude']
const PLANS: readonly AgentEngine[] = enginesWith((c) => c.modes.includes('plan'))
const EFFORTS: readonly AgentEngine[] = enginesWith((c) => c.efforts.length > 0)
const MCP: readonly AgentEngine[] = enginesWith((c) => c.mcp !== 'none')
const REMOTE: readonly AgentEngine[] = enginesWith((c) => c.remote !== false)

const command = (id: string) => (): void => void runCommand(id)
const settings = (tab: SettingsTab) => ({ s }: AppCommandCtx): void => s.openSettings(tab)

export function resolveModel(arg: string, models: SupportedModel[], engine: AgentEngine): ModelId | undefined {
  const a = arg.toLowerCase()
  return engineModels(models, engine).find((m) =>
    [m.value, m.displayName, m.value.slice(ENGINES[engine].prefix.length)].some((n) => n.toLowerCase() === a)
  )?.value
}

export function resolveEffort(arg: string, levels: string[] | undefined, engine: AgentEngine): ThinkingMode | undefined {
  const a = arg.toLowerCase() === 'xhigh' ? 'extra' : arg.toLowerCase()
  return availableRungs(levels, engine).find((r) => r.value === a || r.label.toLowerCase() === a)?.value
}

function setModel({ s, engine }: AppCommandCtx, arg: string): void {
  const to = resolveModel(arg, s.supportedModels, engine)
  const from = listedModel(pillModel(s), s.supportedModels)
  const tokens = s.activeId ? (s.usage[s.activeId]?.contextTokens ?? 0) : 0
  if (!to || upSwitchBurns(engine, from, to, tokens)) return void runCommand('model')
  applyOption(s, optionPatch(s, 'model', to))
}

function setEffort({ s, engine }: AppCommandCtx, arg: string): void {
  const model = listedModel(pillModel(s), s.supportedModels)
  const to = resolveEffort(arg, s.supportedModels.find((m) => m.value === model)?.supportedEffortLevels, engine)
  if (!to) return void runCommand('effort')
  applyOption(s, optionPatch(s, 'thinking', to))
}

function togglePlan({ s, sessionId }: AppCommandCtx, arg: string): void {
  if (s.sessions.find((x) => x.id === sessionId)?.readOnly === 'review') return
  const plan = s.effectiveOptions(sessionId).permissionMode === 'plan'
  applyOption(s, { permissionMode: plan && !arg ? 'default' : 'plan' })
}

function showUsage({ s, engine }: AppCommandCtx): void {
  if (!s.sidebarOpen || !openPlanBox(engine)) runCommand('insights')
}

function rename({ s, sessionId }: AppCommandCtx, arg: string): void {
  if (arg) void s.renameSession(sessionId!, arg)
  else runCommand('rename')
}

function pickStyle({ s, sessionId }: AppCommandCtx, arg: string): void {
  if (!sessionId) return s.openSettings('claude')
  if (!arg) return s.requestComposer('style')
  void s.listOutputStyles(sessionId).then((styles) => {
    const hit = styles.find((n) => n.toLowerCase() === arg.toLowerCase())
    const now = useStore.getState()
    if (hit) now.setSessionOption(sessionId, { outputStyle: hit })
    else if (now.activeId === sessionId) now.requestComposer('style')
  })
}

const toggleFastMode = ({ s }: AppCommandCtx): void => (fastOffered(s) ? toggleFast(s) : void runCommand('model'))

const openSkills = ({ s, engine, sessionId }: AppCommandCtx): void =>
  s.openSettings(engine === 'claude' && sessionId ? 'skillsproj' : 'skillsapp')

const LIVE = new Set(['running', 'pending', 'paused'])

export function currentWorkflow(s: AppState, sessionId: string): string | undefined {
  const cards = (s.threads[sessionId] ?? []).flatMap((it) => (it.role === 'action' && it.card.tool === 'Workflow' ? [it.card.id] : []))
  const tasks = Object.values(s.tasks[sessionId] ?? {})
  return cards.findLast((id) => tasks.some((t) => t.toolUseId === id && LIVE.has(t.status))) ?? cards.at(-1)
}

export function openWorkflow(s: AppState, sessionId: string): void {
  const id = currentWorkflow(s, sessionId)
  if (id) s.openAgent(id)
  else s.focusBackgroundTasks()
}

export function openChanges(s: AppState): void {
  if (s.pressHeldTool('changes')) return
  if (s.sideHidden) s.showSide()
  if (!changesShownAt(s)) s.summonTool('changes')
}

const showChanges = ({ s }: AppCommandCtx): void => openChanges(s)

export function lastAnswer(s: AppState, sessionId: string): string {
  const items = s.threads[sessionId] ?? []
  const from = items.findLastIndex((it) => it.role === 'user' && !it.steer)
  return assistantText(items.slice(from + 1).filter((it) => !subAgentParentId(it)))
}

function copyLastAnswer({ s, sessionId }: AppCommandCtx): void {
  const text = lastAnswer(s, sessionId!)
  if (!text) return s.flashHint('No answer to copy yet', 2500)
  void copyText(text).then((ok) => ok && s.flashHint('Copied the last answer', 2000))
}

function rewindLast({ s, sessionId }: AppCommandCtx): void {
  if (s.runMeta[sessionId!]) return s.flashHint('Rewind after this turn ends', 3000)
  const last = (s.threads[sessionId!] ?? []).findLast((it) => it.role === 'user' && !!it.checkpointUuid)
  if (!last) return s.flashHint('Nothing to rewind yet', 2500)
  s.askRewind(last.id)
}

function fork({ s, engine }: AppCommandCtx, arg: string): void {
  const to = ALL.find((e) => e === arg.toLowerCase())
  void s.forkActive(to && to !== engine ? to : undefined)
}

function setTheme({ s }: AppCommandCtx, arg: string): void {
  const pref = THEMES.find((t) => t.value === arg.toLowerCase())?.value
  if (pref) s.setThemePref(pref)
  else s.openSettings('general')
}

function sideChat({ s, sessionId }: AppCommandCtx, arg: string): void {
  if (arg) void s.startAside(sessionId!, arg)
  else s.openNewAside()
}

export const APP_COMMANDS: AppCommand[] = [
  { name: 'model', description: 'Switch the model', argumentHint: '[name]', example: '/model sonnet', engines: ALL, newView: true, run: setModel },
  { name: 'effort', description: 'Set the effort', argumentHint: '[level]', example: '/effort high', engines: EFFORTS, newView: true, run: setEffort },
  { name: 'plan', description: 'Plan mode on or off', engines: PLANS, newView: true, run: togglePlan },
  { name: 'fast', description: 'Fast mode on or off', engines: ALL, newView: true, when: fastOffered, run: toggleFastMode },
  { name: 'output-style', description: 'Output style', argumentHint: '[name]', engines: CLAUDE, newView: true, run: pickStyle },
  { name: 'permissions', aliases: ['allowed-tools'], description: 'Permission rules', engines: ALL, newView: true, run: settings('projpermissions') },
  { name: 'mcp', description: 'MCP servers', engines: MCP, newView: false, run: ({ s, sessionId }) => s.openMcp({ mode: 'roster', sessionId: sessionId! }) },
  { name: 'context', description: 'Context usage', engines: ALL, newView: false, run: ({ s }) => s.openContextPanel() },
  { name: 'usage', aliases: ['cost', 'stats'], description: 'Usage and limits', engines: ALL, newView: true, run: showUsage },
  { name: 'status', description: 'Session details', engines: ALL, newView: false, run: command('rail.details') },
  { name: 'config', aliases: ['settings'], description: 'Open settings', engines: ALL, newView: true, run: command('settings') },
  { name: 'rename', aliases: ['name'], description: 'Rename this session', argumentHint: '[title]', engines: ALL, newView: false, run: rename },
  { name: 'fork', aliases: ['branch'], description: 'Fork this session', argumentHint: '[claude|codex|antigravity]', example: '/fork codex', engines: ALL, newView: false, run: fork },
  { name: 'add-dir', description: 'Add a folder', argumentHint: '[path]', engines: ALL, newView: false, run: ({ s, sessionId }, arg) => void s.addSessionDir(sessionId!, arg || undefined) },
  { name: 'rewind', aliases: ['undo', 'checkpoint'], description: 'Rewind to the last prompt', engines: ALL, newView: false, run: rewindLast },
  { name: 'export', description: 'Save as Markdown', engines: ALL, newView: false, run: ({ s, sessionId }) => void s.exportSession(sessionId!) },
  { name: 'resume', aliases: ['continue'], description: 'Find a past session', engines: ALL, newView: true, run: ({ s }) => s.openHistory() },
  { name: 'skills', description: 'Skills', engines: ALL, newView: true, run: openSkills, argToEngine: ['antigravity'] },
  { name: 'agents', aliases: ['hooks'], description: 'Commands, agents and hooks', engines: CLAUDE, newView: true, run: settings('projtools') },
  { name: 'memory', description: 'Project instructions', engines: ALL, newView: true, run: settings('projinstructions') },
  { name: 'diff', description: 'Review changes', engines: ALL, newView: false, run: showChanges },
  { name: 'review', description: 'Code review', engines: ALL, newView: false, run: ({ s }) => s.requestComposer('review') },
  { name: 'copy', description: 'Copy the last answer', engines: ALL, newView: false, run: copyLastAnswer },
  { name: 'plugin', aliases: ['plugins', 'marketplace'], description: 'Plugins', engines: ALL, newView: true, run: ({ s, engine, sessionId }) => s.openPlugins({ engine, ...(sessionId ? { sessionId } : {}) }) },
  { name: 'remote-control', aliases: ['rc'], description: 'Remote control', engines: REMOTE, newView: false, when: activeRemoteOffered, run: ({ s }) => s.openRemoteControl() },
  { name: 'tasks', aliases: ['bashes'], description: 'Background tasks', engines: ALL, newView: false, run: ({ s }) => s.focusBackgroundTasks() },
  { name: 'workflows', description: 'The current workflow run', engines: CLAUDE, newView: false, run: ({ s, sessionId }) => openWorkflow(s, sessionId!) },
  { name: 'help', aliases: ['keybindings'], description: 'Keyboard shortcuts', engines: ALL, newView: true, run: command('shortcuts') },
  { name: 'theme', description: 'Light, dark or system', argumentHint: '[light|dark|system]', engines: ALL, newView: true, run: setTheme },
  { name: 'side', aliases: ['btw'], description: 'Ask in a side chat', argumentHint: '[question]', engines: ALL, newView: false, run: sideChat },
  { name: 'clear', description: 'Clear the conversation', engines: ALL, newView: false },
  { name: 'compact', description: 'Compact the conversation', engines: ALL, newView: false },
  { name: 'loop', description: 'Repeat a prompt here', example: '/loop 10m check CI on PR #482', engines: ALL, newView: false },
  { name: 'send-message', description: 'Message another session', engines: CLAUDE, newView: false },
  ...CLI_SCREEN_COMMANDS
]

export function offeredAppCommands(engine: AgentEngine, inSession: boolean): AppCommand[] {
  return APP_COMMANDS.filter((c) => c.engines.includes(engine) && (inSession || c.newView))
}

export function findAppCommand(word: string, engine: AgentEngine, inSession: boolean): AppCommand | undefined {
  const w = word.toLowerCase()
  return offeredAppCommands(engine, inSession).find((c) => c.name === w || !!c.aliases?.includes(w))
}

const asSlash = ({ name, description, argumentHint, aliases }: AppCommand): SlashCommand => ({
  name,
  description,
  kind: 'command',
  ...(argumentHint ? { argumentHint } : {}),
  ...(aliases ? { aliases } : {})
})

export function withAppCommands(rows: SlashCommand[], engine: AgentEngine, inSession: boolean): SlashCommand[] {
  const offered = offeredAppCommands(engine, inSession)
  const owned = new Set(offered.flatMap((c) => [c.name, ...(c.aliases ?? [])]))
  const kept = rows.filter((r) => !owned.has(r.name) && !r.aliases?.some((a) => owned.has(a)))
  const shown = offered.filter((c) => c.when?.(useStore.getState()) ?? true)
  return [...shown.map(asSlash), ...kept].sort((a, b) => a.name.localeCompare(b.name))
}

export function slashRows(rows: SlashCommand[], engine: AgentEngine, inSession: boolean, q: string): Extract<SlashRow, { kind: 'command' }>[] {
  const offered = offeredAppCommands(engine, inSession)
  return rankByRelevance(withAppCommands(rows, engine, inSession), q, (c) => ({ name: c.name, aliases: c.aliases })).map(
    (c) => ({ ...c, kind: 'command', itemKind: c.kind, app: offered.find((a) => a.name === c.name) })
  )
}

function runApp(app: AppCommand, engine: AgentEngine, arg: string): void {
  const s = useStore.getState()
  app.run?.({ s, engine, sessionId: s.activeId }, arg)
}

export function runPicked(row: SlashRow, engine: AgentEngine, clear: () => void, complete?: boolean): boolean {
  const app = row.kind === 'command' ? row.app : undefined
  if (!app?.run || (complete && app.argumentHint)) return false
  clear()
  runApp(app, engine, '')
  return true
}

export function runTyped(
  typed: string,
  engine: AgentEngine,
  inSession: boolean,
  clear: (keep: boolean) => void
): AppCommand | undefined {
  const m = /^\/(\S+)(?:\s+([\s\S]*))?$/.exec(typed.trim())
  const app = m ? findAppCommand(m[1]!, engine, true) : undefined
  if (!app?.run) return undefined
  const arg = (m?.[2] ?? '').trim()
  if (arg && app.argToEngine?.includes(engine)) return undefined
  if (!inSession && !app.newView) return app
  clear(!app.argumentHint && !!arg)
  runApp(app, engine, arg)
  return app
}

export function dropCommandWord(segs: DocSeg[]): DocSeg[] {
  const [first, ...rest] = segs
  if (first?.k !== 'text') return segs
  const text = first.text.replace(/^\s*\/\S+\s*/, '')
  return text ? [{ k: 'text', text }, ...rest] : rest
}
