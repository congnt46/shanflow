// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { State } from './types'
import type { PanelFacet } from './surface-types'
import { workflowAgentDrillIndex } from './workflow-agent-drill'
import { findTask, planFor } from '../tasks/task-fold'

type TermDockState = Pick<
  State,
  'panelFacet' | 'dockCollapsed' | 'sideHidden' | 'reviewDocked' | 'placements' | 'activeId' | 'view'
>

export function termDockShown(s: TermDockState): boolean {
  return s.panelFacet === 'terminal' && panelOpen(s) && !reviewDockShown(s)
}

export function terminalOnScreen(s: TermDockState & Pick<State, 'termAt' | 'termBottom'>): boolean {
  return s.termAt != null || s.termBottom || termDockShown(s)
}

type BrowserDockState = Pick<
  State,
  | 'browserFull'
  | 'browserFloat'
  | 'browserPop'
  | 'browserOn'
  | 'panelFacet'
  | 'dockCollapsed'
  | 'sideHidden'
  | 'activeId'
  | 'view'
  | 'reviewDocked'
  | 'placements'
>

export function browserOnScreen(s: BrowserDockState): boolean {
  if (s.browserFull || s.browserFloat) return true
  return s.panelFacet === 'browser' && panelOpen(s) && !reviewDockShown(s)
}

export { browserShownId } from '../components/browser/state/shown'

export function browserPageDocked(s: BrowserDockState): boolean {
  return !s.browserFull && !s.browserFloat && !s.browserPop && !!s.activeId && !!s.browserOn[s.activeId] && browserOnScreen(s)
}

export function isDockShownView(view: State['view']): boolean {
  return view === 'session' || view === 'files'
}

export function panelOpen(s: Pick<State, 'dockCollapsed' | 'sideHidden'>): boolean {
  return !s.dockCollapsed && !s.sideHidden
}

type FilesShownState = Pick<State, 'filesAt' | 'filesFile' | 'panelFacet' | 'dockCollapsed' | 'sideHidden' | 'activeId' | 'view'>

export function filesFileDocked(s: FilesShownState): boolean {
  return !!s.filesFile && s.filesAt == null && s.panelFacet === 'files' && panelOpen(s) && !!s.activeId && isDockShownView(s.view)
}

export function filesFullShown(s: Pick<State, 'filesAt' | 'activeId' | 'view'>): boolean {
  return s.filesAt === 'full' && !!s.activeId && isDockShownView(s.view)
}

export function reviewDockShown(
  s: Pick<State, 'reviewDocked' | 'placements' | 'activeId' | 'view'>
): boolean {
  if (!s.reviewDocked || !s.activeId || !isDockShownView(s.view)) return false
  return s.placements.changes === 'dock'
}

type RailState = Pick<
  State,
  | 'railAuto'
  | 'sideHidden'
  | 'view'
  | 'dockCollapsed'
  | 'reviewFull'
  | 'reviewFloat'
  | 'reviewDocked'
  | 'placements'
  | 'filesAt'
  | 'activeId'
  | 'browserFull'
  | 'browserFloat'
  | 'termAt'
  | 'termBottom'
  | 'detailsAt'
  | 'tasksAt'
  | 'asides'
  | 'asidePlacement'
>

const FULLS: readonly (readonly [PanelFacet, (s: RailState) => boolean])[] = [
  ['changes', (s) => s.reviewFull],
  ['browser', (s) => s.browserFull],
  ['terminal', (s) => s.termAt === 'full'],
  ['details', (s) => s.detailsAt === 'full'],
  ['files', filesFullShown]
]

export function fullFacets(s: RailState): PanelFacet[] {
  return FULLS.filter(([, on]) => on(s)).map(([facet]) => facet)
}

function fullShown(s: RailState): boolean {
  return FULLS.some(([, on]) => on(s))
}

function panelShown(s: RailState): boolean {
  return fullShown(s) || !s.dockCollapsed || reviewDockShown(s)
}

type SideState = RailState & Pick<State, 'panelFacet'>

const FLOATS: readonly (readonly [PanelFacet, (s: RailState) => boolean])[] = [
  ['terminal', (s) => s.termAt === 'float'],
  ['browser', (s) => s.browserFloat],
  ['details', (s) => s.detailsAt === 'float'],
  ['changes', (s) => s.reviewFloat],
  ['files', (s) => s.filesAt === 'float'],
  ['tasks', (s) => s.tasksAt === 'float'],
  ['asides', (s) => s.asidePlacement === 'float' && !!s.activeId && !!s.asides[s.activeId]?.open]
]

export function floatedFacet(s: RailState): PanelFacet | null {
  return FLOATS.find(([, on]) => on(s))?.[0] ?? null
}

export function dockedFacet(s: SideState): PanelFacet | null {
  if (fullShown(s)) return null
  if (reviewDockShown(s)) return 'changes'
  return panelOpen(s) && isDockShownView(s.view) ? s.panelFacet : null
}

export function sideOpen(s: SideState): PanelFacet | null {
  if (fullShown(s)) return null
  const floated = FLOATS.find(([, on]) => on(s))
  if (floated) return floated[0]
  if (reviewDockShown(s)) return 'changes'
  return panelOpen(s) ? s.panelFacet : null
}

export type ShownAt = 'full' | 'float' | 'dock'

function fullFacet(s: RailState): PanelFacet | null {
  return fullFacets(s)[0] ?? null
}

export function shownPanel(s: SideState): { facet: PanelFacet; at: ShownAt } | null {
  const full = fullFacet(s)
  if (full) return { facet: full, at: 'full' }
  const floated = FLOATS.find(([, on]) => on(s))
  if (floated) return { facet: floated[0], at: 'float' }
  if (reviewDockShown(s)) return { facet: 'changes', at: 'dock' }
  return panelOpen(s) && isDockShownView(s.view) ? { facet: s.panelFacet, at: 'dock' } : null
}

export function sideFree(s: RailState): boolean {
  const overUp =
    s.termAt != null || s.detailsAt != null || s.tasksAt != null || s.reviewFloat || s.filesAt === 'float' || s.browserFloat
  return s.view === 'session' && !s.sideHidden && !overUp && !panelShown(s)
}

export function railAway(s: RailState): boolean {
  return s.railAuto && !s.sideHidden && s.view !== 'files' && !s.termBottom && !panelShown(s) && !FLOATS.some(([, on]) => on(s))
}

export function railFloatHeld(s: RailState): boolean {
  return s.railAuto && !s.sideHidden && s.view !== 'files' && !panelShown(s) && FLOATS.some(([, on]) => on(s))
}

export function isWorkflowDrill(
  s: Pick<State, 'activeId' | 'tasks' | 'workflowPlans'>,
  id: string
): boolean {
  if (workflowAgentDrillIndex(id) !== undefined) return true
  const tasks = s.activeId ? s.tasks[s.activeId] : undefined
  const task = findTask(tasks, id)
  const plans = s.activeId ? s.workflowPlans[s.activeId] : undefined
  if (planFor(plans, id, task) !== undefined) return true
  return task?.workflowName !== undefined || task?.taskType === 'local_workflow'
}

export function tasksDetailId(
  s: Pick<State, 'activeId' | 'tasks' | 'workflowPlans' | 'agentStack'>
): string | undefined {
  for (let i = s.agentStack.length - 1; i >= 0; i--) {
    const id = s.agentStack[i]!
    if (!isWorkflowDrill(s, id)) return id
  }
  return undefined
}

export function workflowDrillId(
  s: Pick<State, 'activeId' | 'tasks' | 'workflowPlans' | 'agentStack'>
): string | undefined {
  const n = s.agentStack.length
  const id = s.agentStack[workflowAgentDrillIndex(s.agentStack[n - 1]) === undefined ? n - 1 : n - 2]
  return id && isWorkflowDrill(s, id) ? id : undefined
}
