// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { ProjectId, ScheduleTarget, Session } from '@shared/protocol'
import { useStore } from '../../store'
import { Check } from '../icons'
import { FilterField } from '../lib/FilterField'
import { RailMenu, type MenuPos } from '../sidebar/RailMenu'
import { WsTile } from '../titlebar/ws-tile'
import { useReturnFocus } from './focus'
import { ChevMark, FolderMark } from './marks'
import { menuUnder } from './ScheduleMenu'
import { targetSession } from './schedule-actions'
import { onFilterEscape } from '../lib/overlay/escape'
import { Seg, type Option } from './form-controls'

const SESSIONS_SHOWN = 40

export interface RunsIn {
  projectId: ProjectId
  target: ScheduleTarget
}

function RunsInValue({ value, how = false }: { value: RunsIn; how?: boolean }) {
  const project = useStore((s) => s.projects.find((p) => p.id === value.projectId)?.name)
  const sid = targetSession(value.target)
  const session = useStore((s) => (sid ? s.sessions.find((x) => x.id === sid)?.title : undefined))
  if (value.target.kind === 'session')
    return (
      <span className="rin-v">
        <span className="hash">#</span>
        {session ?? 'A removed session'}
        {(how || project) && <span className="how">{how ? 'same session each time' : project}</span>}
      </span>
    )
  return (
    <span className="rin-v">
      <FolderMark />
      {project ?? 'Pick a project'}
    </span>
  )
}

export function RunsInFact({ value }: { value: RunsIn }) {
  return (
    <span className="fixed">
      <RunsInValue value={value} how />
    </span>
  )
}

function matches(session: Session, query: string): boolean {
  return !query || session.title.toLowerCase().includes(query.toLowerCase())
}

interface MenuProps {
  value: RunsIn
  pos: MenuPos
  onPick: (v: RunsIn) => void
  onClose: () => void
  trigger: React.RefObject<HTMLButtonElement | null>
}

export function stepOption(e: KeyboardEvent<HTMLDivElement>): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const stops = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="option"], input'))
  const at = stops.indexOf(document.activeElement as HTMLElement)
  const next = stops[at + (e.key === 'ArrowDown' ? 1 : -1)]
  if (!next) return
  e.preventDefault()
  next.focus()
}

function ProjectName({ id }: { id: ProjectId }) {
  const project = useStore((s) => s.projects.find((p) => p.id === id))
  const ws = useStore((s) => (s.workspaces.length > 1 ? s.workspaces.find((w) => w.id === project?.workspaceId) : undefined))
  return (
    <>
      {ws && <WsTile ws={ws} initial />}
      {project?.name}
    </>
  )
}

function AddProject({ worktree, onPick }: { worktree: boolean; onPick: (v: RunsIn) => void }) {
  const addProject = useStore((s) => s.addProject)
  const add = async (): Promise<void> => {
    await addProject()
    const s = useStore.getState()
    const project = s.projects.find((p) => p.id === s.selectedProjectId)
    if (project) onPick({ projectId: project.id, target: { kind: 'new-session', worktree } })
  }
  return (
    <button type="button" role="option" aria-selected={false} onClick={() => void add()}>
      <FolderMark />
      Add project…
    </button>
  )
}

function RunsInMenu({ value, pos, onPick, onClose, trigger }: MenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  useReturnFocus()
  useEffect(() => {
    const menu = ref.current
    ;(menu?.querySelector<HTMLElement>('[aria-checked="true"]') ?? menu?.querySelector<HTMLElement>('button, input'))?.focus()
  }, [])
  const pick = (v: RunsIn): void => {
    onPick(v)
    onClose()
  }
  const kind = value.target.kind === 'session' ? 'sessions' : 'projects'
  return (
    <RailMenu pos={pos} onClose={onClose} className="sch-menu rin-menu" menuRef={ref} alsoInside={[trigger]}>
      <div role="listbox" aria-label={kind === 'sessions' ? 'Session' : 'Project'} onKeyDown={stepOption}>
        {kind === 'sessions' ? <SessionOptions value={value} onPick={pick} /> : <ProjectOptions value={value} onPick={pick} />}
      </div>
    </RailMenu>
  )
}

function ProjectOptions({ value, onPick }: { value: RunsIn; onPick: (v: RunsIn) => void }) {
  const projects = useStore((s) => s.projects)
  const worktree = value.target.kind === 'new-session' && value.target.worktree
  if (projects.length === 0) return <AddProject worktree={worktree} onPick={onPick} />
  return projects.map((p) => {
    const on = value.projectId === p.id
    return (
      <button key={p.id} type="button" role="option" aria-checked={on} aria-selected={on} onClick={() => onPick({ projectId: p.id, target: { kind: 'new-session', worktree } })}>
        <FolderMark />
        <ProjectName id={p.id} />
        {on && <Check className="rm-cur" />}
      </button>
    )
  })
}

function SessionOptions({ value, onPick }: { value: RunsIn; onPick: (v: RunsIn) => void }) {
  const sessions = useStore((s) => s.sessions)
  const [query, setQuery] = useState('')
  const shown = sessions
    .filter((x) => !x.archived && matches(x, query))
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
    .slice(0, SESSIONS_SHOWN)
  return (
    <>
      <div className="rin-find">
        <FilterField
          placeholder="Find a session"
          aria-label="Find a session"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onFilterEscape(query, () => setQuery(''))}
        />
      </div>
      {shown.map((x) => {
        const on = value.target.kind === 'session' && value.target.sessionId === x.id
        return (
          <button key={x.id} type="button" role="option" aria-checked={on} aria-selected={on} onClick={() => onPick({ projectId: x.projectId, target: { kind: 'session', sessionId: x.id } })}>
            <span className="hash">#</span>
            <span className="rin-t">{x.title}</span>
            <span className="meta">
              <ProjectName id={x.projectId} />
            </span>
            {on && <Check className="rm-cur" />}
          </button>
        )
      })}
    </>
  )
}

type Kind = 'new' | 'same'

function firstSession(sessions: readonly Session[], projectId: ProjectId): Session | undefined {
  const open = sessions
    .filter((x) => !x.archived && !(x.scheduledRun && !x.scheduledRun.continued))
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
  return open.find((x) => x.projectId === projectId) ?? open[0]
}

function useKindSwitch(value: RunsIn, onPick: (v: RunsIn) => void): { kind: Kind; canSame: boolean; switchTo: (k: Kind) => void } {
  const sessions = useStore((s) => s.sessions)
  const [last, setLast] = useState<Partial<Record<Kind, RunsIn>>>({})
  const kind: Kind = value.target.kind === 'session' ? 'same' : 'new'
  const fallback = firstSession(sessions, value.projectId)
  const switchTo = (k: Kind): void => {
    const next =
      last[k] ??
      (k === 'same'
        ? fallback && { projectId: fallback.projectId, target: { kind: 'session' as const, sessionId: fallback.id } }
        : { projectId: value.projectId, target: { kind: 'new-session' as const, worktree: false } })
    if (!next) return
    setLast({ ...last, [kind]: value })
    onPick(next)
  }
  return { kind, canSame: !!last.same || !!fallback, switchTo }
}

export function RunsInPicker({ value, projectsOnly, onPick }: { value: RunsIn; projectsOnly: boolean; onPick: (v: RunsIn) => void }) {
  const [menu, setMenu] = useState<MenuPos | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const { kind, canSame, switchTo } = useKindSwitch(value, onPick)
  const options: Option<Kind>[] = [
    { value: 'new', label: 'New session each time' },
    { value: 'same', label: 'Same session each time', disabled: projectsOnly || !canSame }
  ]
  return (
    <>
      <Seg label="Runs in" value={kind} options={options} onPick={switchTo} />
      <button
        ref={trigger}
        type="button"
        className="pick rin"
        aria-haspopup="listbox"
        aria-expanded={!!menu}
        aria-label={kind === 'same' ? 'Session' : 'Project'}
        onClick={(e) => setMenu(menu ? null : menuUnder(e.currentTarget))}
      >
        <RunsInValue value={value} />
        <ChevMark />
      </button>
      {menu && <RunsInMenu value={value} pos={menu} onPick={onPick} onClose={() => setMenu(null)} trigger={trigger} />}
    </>
  )
}
