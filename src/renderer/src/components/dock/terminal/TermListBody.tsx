// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../../store'
import { SmartRunsGroup } from '../../smartrun/SmartRunsGroup'
import { TerminalsGroup } from './TerminalsGroup'
import type { TermListPlacement } from '../../../store/slices/term-layout'

export function TermListBody(): React.JSX.Element {
  const activeId = useStore((s) => s.activeId)
  const projectId = useStore((s) => (s.activeId ? s.sessions.find((x) => x.id === s.activeId)?.projectId : undefined) ?? null)
  if (!activeId)
    return (
      <div className="pfacet-body">
        <div className="ov-empty">No active session.</div>
      </div>
    )
  return (
    <div className="t-list">
      {projectId && <TerminalsGroup sessionId={activeId} projectId={projectId} />}
      {projectId && <SmartRunsGroup projectId={projectId} />}
    </div>
  )
}

const LINES = 'M2.5 4h11M2.5 8h6M2.5 12h6'
const AWAY = 'M13.5 7.5 11 10l2.5 2.5'
const BACK = 'M11 7.5l2.5 2.5-2.5 2.5'

export function TermListToggle({ placement }: { placement: TermListPlacement }): React.JSX.Element {
  const off = useStore((s) => !!s.termListOff[placement])
  const toggle = useStore((s) => s.toggleTermList)
  const says = off ? 'Show list' : 'Hide list'
  return (
    <button className="ih-btn lt-btn" aria-expanded={!off} data-tip={says} aria-label={says} onClick={() => toggle(placement)}>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <path d={LINES + (off ? BACK : AWAY)} />
      </svg>
    </button>
  )
}
