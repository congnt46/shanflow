// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, useState, type KeyboardEvent } from 'react'
import type { ScheduleDraft, ScheduleView, ScheduleWhen } from '@shared/protocol'
import { useStore } from '../../store'
import type { ScheduleFormState } from '../../store/slices/schedules'
import { ScheduleClock } from '../icons'
import { isCmdOrCtrl, isComposing } from '../lib/keyboard'
import { keyText } from '../lib/chords'
import { trace } from '../lib/trace'
import { useReturnFocus } from './focus'
import { useModalFocus } from '../lib/overlay/useModalFocus'
import { RunsInFact, RunsInPicker, type RunsIn } from './RunsInPicker'
import { NewSessionRows, SessionFact, useRunsOn, type RunsOn } from './RunsOnRows'
import { WhenRow } from './WhenRow'
import { bumpPastToday, echoOf, fieldsOf, forTarget, suggestName, whenOf, type Echo, type WhenFields } from './when-form'
import { useClock } from './schedule-actions'

const log = trace('schedules')

const formKeys = new WeakMap<object, number>()
let lastKey = 0
const keyOf = (form: object): number => {
  const known = formKeys.get(form)
  if (known !== undefined) return known
  formKeys.set(form, ++lastKey)
  return lastKey
}

export function ScheduleForm() {
  const form = useStore((s) => s.scheduleForm)
  if (!form) return null
  return <FormSheet key={keyOf(form)} form={form} />
}

const sameWhen = (a: ScheduleWhen, b: ScheduleWhen): boolean => JSON.stringify(a) === JSON.stringify(b)

function draftToSave(draft: ScheduleDraft, when: ScheduleWhen, name: string, runsOn: RunsOn): ScheduleDraft {
  if (draft.target.kind === 'session') {
    const { id, projectId, prompt, target } = draft
    return { ...(id ? { id } : {}), projectId, name: '', prompt, when, target }
  }
  const { engine, model, effort, mode } = runsOn
  return { ...draft, name: name.trim() || suggestName(draft.prompt), when, engine, model, effort, permissionMode: mode }
}

interface FormModel {
  now: number
  draft: ScheduleDraft
  setDraft: (draft: ScheduleDraft) => void
  fields: WhenFields
  setFields: (fields: WhenFields) => void
  name: string
  setName: (name: string) => void
  inSession: boolean
  when: ScheduleWhen | null
  echo: Echo | null
  runsOn: RunsOn
  onRunsIn: (v: RunsIn) => void
  dirty: boolean
}

function useFormModel(form: ScheduleFormState, view: ScheduleView | undefined): FormModel {
  const now = useClock()
  const [draft, setDraft] = useState<ScheduleDraft>(form.draft)
  const [fields, setFields] = useState<WhenFields>(() => fieldsOf(form.draft.when, form.draft.target.kind === 'session', now))
  const [opened] = useState(() => JSON.stringify([form.draft, fields]))
  const [named, setNamed] = useState(!!form.draft.name.trim() || !!form.editId)
  const runsOn = useRunsOn(draft)
  const inSession = draft.target.kind === 'session'
  const shown = bumpPastToday(fields, now)
  const when = whenOf(shown, form.draft.when, now)
  const unchanged = !!view && !!when && sameWhen(when, view.when) && view.target.kind === draft.target.kind
  const echo = when && echoOf({ when, inSession, now, endsAt: view?.expiresAt, ...(unchanged && view ? { next: view.nextFireAt } : {}) })
  return {
    now,
    draft,
    setDraft,
    fields: shown,
    setFields,
    name: named ? draft.name : suggestName(draft.prompt),
    setName: (name) => {
      setNamed(true)
      setDraft({ ...draft, name })
    },
    inSession,
    when,
    echo,
    runsOn,
    onRunsIn: (v) => {
      setDraft({ ...draft, projectId: v.projectId, target: v.target })
      setFields(forTarget(shown, v.target.kind === 'session', now))
    },
    dirty: JSON.stringify([draft, fields]) !== opened
  }
}

function overlayAbove(e: globalThis.KeyboardEvent): boolean {
  const s = useStore.getState()
  if (s.quitSheet || s.commandPalette || s.settingsOpen || s.mcpOpen || s.glance) return true
  const menu = e.key === 'Escape' ? '.rail-menu.sch-menu' : '.rail-menu.sch-menu:not(.tpop)'
  return !!document.querySelector(menu) || document.querySelectorAll('.exit-scrim').length > 1
}

function FormFields({ m, editRepeat, editTask }: { m: FormModel; editRepeat: boolean; editTask: boolean }) {
  const runsIn: RunsIn = { projectId: m.draft.projectId, target: m.draft.target }
  return (
    <div className="tf-grid">
      <span className="k">Runs in</span>
      <div className="c rin-c">{editRepeat ? <RunsInFact value={runsIn} /> : <RunsInPicker value={runsIn} projectsOnly={editTask} onPick={m.onRunsIn} />}</div>
      {!m.inSession && (
        <>
          <span className="k">Name</span>
          <div className="c">
            <input className="fld" aria-label="Name" value={m.name} onChange={(e) => m.setName(e.target.value)} />
          </div>
        </>
      )}
      <span className="k">Prompt</span>
      <div className="c">
        <textarea
          className="fld"
          aria-label="Prompt"
          rows={m.inSession ? 2 : 4}
          autoFocus
          placeholder={m.inSession ? 'Sent into the session as you’d type it' : 'Each run starts fresh, so say everything it needs.'}
          value={m.draft.prompt}
          onChange={(e) => m.setDraft({ ...m.draft, prompt: e.target.value })}
        />
      </div>
      <span className="k">Schedule</span>
      <div className="c sched">
        <WhenRow fields={m.fields} onFields={m.setFields} inSession={m.inSession} now={m.now} kept={m.draft.when} echo={m.echo} />
      </div>
      {m.draft.target.kind === 'session' ? (
        <>
          <span className="k">Runs on</span>
          <div className="c">
            <SessionFact sessionId={m.draft.target.sessionId} />
          </div>
        </>
      ) : (
        <NewSessionRows draft={m.draft} value={m.runsOn} onDraft={m.setDraft} />
      )}
    </div>
  )
}

function FormSheet({ form }: { form: ScheduleFormState }) {
  const close = useStore((s) => s.closeScheduleForm)
  const saveSchedule = useStore((s) => s.saveSchedule)
  const deleteSchedule = useStore((s) => s.deleteSchedule)
  const view = useStore((s) => (form.editId ? s.schedules.find((t) => t.id === form.editId) : undefined))
  const m = useFormModel(form, view)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  useReturnFocus()
  useModalFocus(sheetRef)
  const editRepeat = !!form.editId && form.draft.target.kind === 'session'
  const ready = !!m.when && !m.echo?.warn && !!m.draft.prompt.trim() && !!m.draft.projectId && !busy
  const submit = (): void => {
    if (!ready || !m.when) return
    const out = draftToSave(m.draft, m.when, m.name, m.runsOn)
    log('save', { id: out.id, target: out.target.kind, when: out.when.kind })
    setBusy(true)
    setError(null)
    saveSchedule(out)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false))
  }
  const stop = (): void => {
    if (!form.editId) return
    log('stop-repeat', { id: form.editId })
    void deleteSchedule(form.editId)
    close()
  }
  const cancelRef = useRef<HTMLButtonElement>(null)
  const onKeyDown = (e: KeyboardEvent): void => {
    if (isComposing(e) || e.defaultPrevented || overlayAbove(e.nativeEvent)) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (m.dirty) cancelRef.current!.focus()
      else close()
    } else if (e.key === 'Enter' && isCmdOrCtrl(e)) {
      e.preventDefault()
      submit()
    }
  }
  const title = form.editId ? 'Edit schedule' : 'New schedule'
  return (
    <div className="exit-scrim sch-scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={sheetRef} className="sheet tf" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={onKeyDown}>
        <div className="sheet-head">
          <ScheduleClock className="ck" />
          <b>{title}</b>
        </div>
        <FormFields m={m} editRepeat={editRepeat} editTask={!!form.editId && !editRepeat} />
        {error && (
          <div className="tf-err" role="alert">
            {error}
          </div>
        )}
        <div className="sheet-actions">
          {editRepeat && (
            <button type="button" className="btn danger" onClick={stop}>
              Stop
            </button>
          )}
          <button ref={cancelRef} type="button" className="btn tf-cancel" onClick={close}>
            Cancel <span className="key">{keyText({ key: 'Escape' })}</span>
          </button>
          <button type="button" className="btn primary" disabled={!ready} onClick={submit}>
            {form.editId ? 'Save' : 'Schedule'} <span className="key">{keyText({ accel: true, key: 'Enter' })}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
