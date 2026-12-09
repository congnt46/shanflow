// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { AgentEngine, RunWhy, ScheduleView } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/codex'
import { formatClock, UNATTENDED_WAIT_MS } from '@shared/schedule-time'
import { useStore } from '../../store'
import { ENGINE_MARK } from '../icons'
import { Switch } from '../settings/controls'
import { isComposing } from '../lib/keyboard'
import { pressed } from '../../toolwindows/toolKeys'
import { modelShortLabel } from '../lib/model-label'
import { modesFor } from '../composer/mode-options'
import type { MenuPos } from '../sidebar/RailMenu'
import { KebabMark, RunGlyphMark } from './marks'
import { FixLink } from './FixLink'
import type { RunFix, RunGlyph } from './run-outcome'
import { RunsTable } from './RunsTable'
import { ScheduleMenu, menuUnder } from './ScheduleMenu'
import { focusLost, focusRowOnMount } from './focus'
import { isRepeat, scheduleName, targetSession, useClock, useRunFacts, useScheduleActions, whenSummary } from './schedule-actions'
import { nextRunWords } from './when-words'
import { FactDot } from '../lib/FactDot'

const OVERLAY = '.exit-scrim, .modal-overlay, [aria-modal="true"], .rail-menu'

function overlayOpen(): boolean {
  const s = useStore.getState()
  return !!(s.commandPalette || s.settingsOpen || s.mcpOpen || s.quitSheet || s.glance) || !!document.querySelector(OVERLAY)
}

function useBackKeys(back: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const esc = e.key === 'Escape' && !e.ctrlKey && !e.metaKey
      if (!(esc || pressed('browserBack', e)) || e.defaultPrevented || isComposing(e) || overlayOpen()) return
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return
      e.preventDefault()
      back()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [back])
}

function Facts({ task, now }: { task: ScheduleView; now: number }) {
  const project = useStore((s) => s.projects.find((p) => p.id === task.projectId)?.name)
  const models = useStore((s) => s.supportedModels)
  const sid = targetSession(task.target)
  const session = useStore((s) => (sid ? s.sessions.find((x) => x.id === sid) : undefined))
  const engine: AgentEngine = task.engine ?? 'claude'
  const Mark = ENGINE_MARK[engine]
  const mode = modesFor(engine).find((m) => m.value === task.permissionMode)?.short
  const parts = [whenSummary(task, now), isRepeat(task) ? `in ${session?.title ?? 'a session'}` : project]
  return (
    <div className="tk-meta">
      {parts.filter(Boolean).map((p, i) => (
        <span key={i} className="fact">
          {p}
        </span>
      ))}
      {task.model && (
        <span className="fact" data-tip={ENGINE_NAME[engine]}>
          <Mark className="em" aria-hidden="true" />
          {modelShortLabel(task.model, models)}
        </span>
      )}
      {mode && <span className="fact">{mode}</span>}
    </div>
  )
}

function heldWords(held: RunWhy | undefined): string | undefined {
  if (held?.kind !== 'usage-limit') return undefined
  return held.resetsAt ? `waits for the reset at ${formatClock(held.resetsAt)}` : 'waits for the usage reset'
}

interface NowState {
  glyph: RunGlyph
  text: string
  need?: boolean
  fix?: RunFix
  title?: string | undefined
}

function nowState(task: ScheduleView, facts: ReturnType<typeof useRunFacts>): NowState | null {
  const run = task.running ? task.runs.find((r) => r.outcome === 'running') : undefined
  const waits = facts.status === 'awaiting-permission' || facts.status === 'awaiting-input'
  if (run && waits) {
    const since = facts.needAt === undefined ? '' : ` since ${formatClock(facts.needAt - UNATTENDED_WAIT_MS)}`
    return { glyph: facts.status === 'awaiting-permission' ? 'perm' : 'ask', text: `Needs you${since}`, need: true, title: facts.needTitle }
  }
  if (run) return { glyph: 'run', text: `Running since ${formatClock(run.firedAt)}` }
  if (task.held?.kind === 'signed-out') return { glyph: 'x', text: 'Signed out', fix: 'sign-in', title: `${ENGINE_NAME[task.held.engine]} is signed out` }
  return null
}

function NowLine({ task, now, facts }: { task: ScheduleView; now: number; facts: ReturnType<typeof useRunFacts> }) {
  const state = nowState(task, facts)
  const held = heldWords(task.held)
  const next = task.nextFireAt === null ? undefined : `${state ? 'next' : 'Next'} run ${nextRunWords(task.nextFireAt, now)}`
  if (!state && !next) return null
  return (
    <div className="tk-next">
      {state && (
        <span className={`now${state.need ? ' need' : ''}`} data-tip={state.title}>
          <RunGlyphMark glyph={state.glyph} />
          <span>
            {state.text}
            {state.fix && (
              <>
                <FactDot />
                <FixLink fix={state.fix} view={task} />
              </>
            )}
          </span>
        </span>
      )}
      {state && next && <FactDot />}
      {next && <span data-tip={held ? 'Runs wait until then' : undefined}>{next}</span>}
      {held && (
        <>
          <FactDot />
          {held}
        </>
      )}
    </div>
  )
}

export function TaskPage({ task, onDelete }: { task: ScheduleView; onDelete: (view: ScheduleView) => void }) {
  const openSchedules = useStore((s) => s.openSchedules)
  const setEnabled = useStore((s) => s.setScheduleEnabled)
  const act = useScheduleActions()
  const facts = useRunFacts(task)
  const now = useClock()
  const [menu, setMenu] = useState<MenuPos | null>(null)
  const more = useRef<HTMLButtonElement>(null)
  const page = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (focusLost()) page.current?.focus()
  }, [task.id])
  const back = (): void => {
    focusRowOnMount(task.id)
    openSchedules(null)
  }
  useBackKeys(back)
  const name = scheduleName(task)
  return (
    <>
      <div className="tk-head">
        <h1 ref={page} tabIndex={-1} data-tip={name}>
          {name}
        </h1>
        <span className="sp" />
        <span className="on-lbl">
          {task.enabled ? 'On' : 'Paused'}
          <Switch on={task.enabled} onChange={(on) => void setEnabled(task.id, on)} ariaLabel={`${name} is ${task.enabled ? 'on' : 'paused'}`} />
        </span>
        {!isRepeat(task) && (
          <button type="button" className="btn" onClick={() => act.runNow(task)}>
            {task.running ? 'Open run' : 'Run now'}
          </button>
        )}
        <button type="button" className="btn" onClick={() => act.edit(task)}>
          Edit
        </button>
        <button
          ref={more}
          type="button"
          className="btn icob"
          aria-label="More"
          data-tip="More"
          aria-haspopup="menu"
          aria-expanded={!!menu}
          onClick={(e) => setMenu(menu ? null : menuUnder(e.currentTarget))}
        >
          <KebabMark />
        </button>
      </div>
      <Facts task={task} now={now} />
      <NowLine task={task} now={now} facts={facts} />
      <div className="tk-lbl">Prompt</div>
      <div className="tk-prompt">{task.prompt}</div>
      {task.runs.length > 0 && (
        <>
          <div className="tk-lbl">Runs</div>
          <RunsTable task={task} now={now} needTitle={facts.needTitle} />
        </>
      )}
      {menu && <ScheduleMenu view={task} pos={menu} page trigger={more} onClose={() => setMenu(null)} onDelete={() => onDelete(task)} />}
    </>
  )
}
