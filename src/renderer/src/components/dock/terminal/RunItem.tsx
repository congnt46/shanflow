// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import type { SmartRunView } from '@shared/protocol'
import { useStore } from '../../../store'
import type { InWindowPlacement } from '../../lib/placement/mode'
import { RunOutput, type RunOutputPart } from '../../smartrun/RunOutput'
import { asksFirst } from '../../smartrun/runMeta'
import { RunHeadButtons, RunHeadState } from '../../smartrun/RunHead'
import { SecondConfirm } from '../../smartrun/SecondConfirm'
import { TermItemShell } from './TermItemShell'

function useRunParts(run: SmartRunView): RunOutputPart[] {
  const output = useStore((s) => s.smartRunOutput[run.id])
  const stopOutput = useStore((s) => s.smartRunStopOutput[run.id])
  const parts = run.steps.flatMap((cmd, i) => {
    const text = output?.[i]
    const state = run.stepStates[i]
    return text != null || (state && state !== 'await' && state !== 'skipped') ? [{ cmd, text: text ?? '' }] : []
  })
  if (stopOutput) parts.push({ cmd: run.stop, text: stopOutput })
  return parts
}

function endedTail(run: SmartRunView): string | undefined {
  const last = run.lastResult
  if (run.status === 'running' || !last) return undefined
  return last.stopped ? 'stopped' : `process ended · exit ${last.exitCode ?? '?'}`
}

export function RunItem({
  placement,
  wide,
  run,
  aside
}: {
  placement: InWindowPlacement
  wide: boolean
  run: SmartRunView
  aside?: ReactNode
}): React.JSX.Element {
  const runSmartRun = useStore((s) => s.runSmartRun)
  const stopSmartRun = useStore((s) => s.stopSmartRun)
  const restartSmartRun = useStore((s) => s.restartSmartRun)
  const openRunAddress = useStore((s) => s.openRunAddress)
  const openSmartRun = useStore((s) => s.openSmartRun)
  const openSmartRunConfirm = useStore((s) => s.openSmartRunConfirm)
  const pending = useStore((s) => s.smartRunPending[run.id])
  const confirming = useStore((s) => s.smartRunConfirm === run.id && s.smartRunPopup !== run.id)
  const parts = useRunParts(run)
  const live = run.status === 'running'

  return (
    <TermItemShell
      placement={placement}
      wide={wide}
      aside={aside}
      className="run-detail"
      name={
        <span className="nm">
          <span className="pname">{run.name}</span>
        </span>
      }
      state={<RunHeadState run={run} pending={pending} className="run-state" onOpenAddress={openRunAddress} />}
      buttons={
        <RunHeadButtons
          run={run}
          pending={pending}
          handlers={{
            onRun: () => (asksFirst(run) ? openSmartRunConfirm(run.id) : runSmartRun(run.id)),
            onStop: () => stopSmartRun(run.id),
            onRestart: () => restartSmartRun(run.id),
            onEdit: () => openSmartRun(run.id)
          }}
        />
      }
    >
      <div className="term-stage run-stage">
        {confirming ? <SecondConfirm run={run} /> : <RunOutput key={run.id} parts={parts} tail={endedTail(run)} live={live} />}
      </div>
    </TermItemShell>
  )
}
