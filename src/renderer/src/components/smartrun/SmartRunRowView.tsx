// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SVGProps } from 'react'
import type { SmartRunView } from '@shared/protocol'
import { RenameableName } from '../lib/RenameableName'
import { Facts } from '../lib/FactDot'
import { RowTrash } from '../lib/RowTrash'
import { useNow } from '../lib/useNow'
import { fmtElapsed, readyAddress, runDisabledReason, runVerb, settledEnd, stopRunTip, UNSEEN_TIP } from './runMeta'
import { WorktreeTag } from '../dock/terminal/WorktreeTag'

export function SmartRunMark(props: SVGProps<SVGSVGElement>): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" {...props}>
      <path d="M2.5 5 L9 9 L2.5 13 Z" />
      <path d="M11.6 0.6 L12.66 2.94 L15 4 L12.66 5.06 L11.6 7.4 L10.54 5.06 L8.2 4 L10.54 2.94 Z" />
    </svg>
  )
}

export type RunPending = 'starting' | 'stopping' | 'restarting'

export const PENDING_WORD: Record<RunPending, string> = {
  starting: 'Starting…',
  stopping: 'Stopping…',
  restarting: 'Restarting…'
}

export function OpenMark(): React.JSX.Element {
  return (
    <svg viewBox="0 0 10 10" className="open-mark" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round">
      <path d="M4 2h4v4M8 2L3.5 6.5" />
    </svg>
  )
}

export function SmartRunRowView({
  run,
  pending,
  selected,
  onOpen,
  onRun,
  onStop,
  onOpenAddress,
  onRename,
  onRemove,
  runWaiting,
  worktree
}: {
  run: SmartRunView
  pending: RunPending | undefined
  selected: boolean
  onOpen: () => void
  onRun: () => void
  onStop: () => void
  onOpenAddress: (url: string) => void
  onRename?: ((name: string) => void) | undefined
  onRemove?: (() => void) | undefined
  runWaiting?: string | undefined
  worktree?: string | undefined
}): React.JSX.Element {
  const unseen = run.status === 'running' && run.service?.state === 'unseen'
  const live = run.status === 'running' && !pending
  return (
    <div
      className={`srun-row${run.status === 'running' ? ' running' : ''}${selected ? ' sel' : ''}`}
      role="button"
      tabIndex={0}
      aria-current={selected || undefined}
      data-tip={unseen && !pending ? UNSEEN_TIP : undefined}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpen()
      }}
    >
      <span className={`t-ic${live ? ' live' : ''}`} aria-hidden="true">
        <SmartRunMark />
      </span>
      {onRename ? (
        <RenameableName name={run.name} editTitle="Rename run" onCommit={onRename} after={<WorktreeTag name={worktree} />} />
      ) : (
        <span className="nm">
          <span className="pname">{run.name}</span>
          <WorktreeTag name={worktree} />
        </span>
      )}
      <span className="rt">
        <RunControl run={run} pending={pending} onRun={onRun} onStop={onStop} onOpenAddress={onOpenAddress} waiting={runWaiting} />
      </span>
      {onRemove && <RowTrash title="Remove run" onRemove={onRemove} />}
    </div>
  )
}

function RunControl({
  run,
  pending,
  onRun,
  onStop,
  onOpenAddress,
  waiting
}: {
  run: SmartRunView
  pending: RunPending | undefined
  onRun: () => void
  onStop: () => void
  onOpenAddress: (url: string) => void
  waiting: string | undefined
}): React.JSX.Element {
  if (pending)
    return (
      <span className="rt-wait">
        <span className="rt-spin" />
        {PENDING_WORD[pending]}
      </span>
    )
  if (run.status === 'running')
    return (
      <>
        <LiveEnd run={run} onOpenAddress={onOpenAddress} />
        <button
          className="run-act stop"
          data-tip={stopRunTip(run)}
          onClick={(e) => {
            e.stopPropagation()
            onStop()
          }}
        >
          <svg viewBox="0 0 10 10">
            <rect x="1.5" y="1.5" width="7" height="7" rx="1" />
          </svg>
          Stop
        </button>
      </>
    )
  const reason = runDisabledReason(run) ?? waiting ?? null
  const end = settledEnd(run)
  const verb = runVerb(run)
  return (
    <>
      {end && (
        <span className={`el${end.tone ? ` ${end.tone}` : ''}`} data-tip={end.tip}>
          <Facts text={end.text} />
        </span>
      )}
      <button
        className="run-act"
        disabled={reason != null}
        data-tip={reason ?? (verb === 'Start' ? 'Runs the recorded start script' : undefined)}
        onClick={(e) => {
          e.stopPropagation()
          onRun()
        }}
      >
        <svg viewBox="0 0 10 10">
          <path d="M2 1.5l6 3.5-6 3.5z" />
        </svg>
        {verb}
      </button>
    </>
  )
}

export function AddrHost({ host }: { host: string }): React.JSX.Element {
  const local = host.startsWith('localhost') ? 'localhost' : ''
  return (
    <span className="ah">
      {local && <span className="ah-l">{local}</span>}
      {host.slice(local.length)}
    </span>
  )
}

function LiveEnd({ run, onOpenAddress }: { run: SmartRunView; onOpenAddress: (url: string) => void }): React.JSX.Element {
  const address = readyAddress(run)
  if (address)
    return (
      <button
        className="el addr live"
        data-tip={`Open ${address.host}`}
        onClick={(e) => {
          e.stopPropagation()
          onOpenAddress(address.url)
        }}
      >
        <AddrHost host={address.host} />
        <OpenMark />
      </button>
    )
  if (run.service?.state === 'starting') return <span className="el live">starting</span>
  return <TickingElapsed startedAt={run.startedAt ?? Date.now()} />
}

function TickingElapsed({ startedAt }: { startedAt: number }): React.JSX.Element {
  const now = useNow()
  return <span className="el live">{fmtElapsed(now - startedAt)}</span>
}
