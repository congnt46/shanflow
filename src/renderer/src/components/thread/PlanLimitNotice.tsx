// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactElement } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { ENGINE_NAME, carryTargets } from '@shared/engines'
import type { AgentEngine } from '@shared/protocol'
import { useStore, type ThreadItem } from '../../store'
import { ENGINE_MARK } from '../icons'
import { engineAvailable } from '../composer/engine-models'
import { focusComposer } from '../lib/composerRecovery'
import { useThreadEngine, useThreadSession } from './thread-engine'

function isLatestTurn(items: ThreadItem[] | undefined, id: string): boolean {
  return items?.findLast((it) => it.role === 'user' || it.id === id)?.id === id
}

export function PlanLimitNotice({ id, children }: { id: string; children: ReactElement }) {
  const sessionId = useThreadSession()
  const engine = useThreadEngine()
  const others = useStore(useShallow((s) => carryTargets(engine).filter((e) => engineAvailable(s, e))))
  const latest = useStore((s) => isLatestTurn(s.threads[sessionId], id))
  const forkActive = useStore((s) => s.forkActive)
  const forking = useStore((s) => s.forking)
  if (others.length === 0 || !latest) return children
  const go = (e: AgentEngine) => (): void => void forkActive(e).then(() => requestAnimationFrame(focusComposer))
  const button = (e: AgentEngine, label: string): ReactElement => {
    const Mark = ENGINE_MARK[e]
    return (
      <button key={e} type="button" className="go-other" disabled={forking} onClick={go(e)}>
        <Mark className={`eng-mark ${e}`} aria-hidden="true" />
        {label}
      </button>
    )
  }
  return (
    <>
      {children}
      <div className="go-others">
        {others.length === 1 ? (
          button(others[0]!, `Continue on ${ENGINE_NAME[others[0]!]}`)
        ) : (
          <>
            <span className="lead" aria-hidden="true">
              Continue on
            </span>
            <div role="group" aria-label="Continue on" className="go-group">
              {others.map((e) => button(e, ENGINE_NAME[e]))}
            </div>
          </>
        )}
      </div>
    </>
  )
}
