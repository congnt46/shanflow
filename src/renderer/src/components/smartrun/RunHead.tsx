// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SmartRunView } from '@shared/protocol'
import { Facts } from '../lib/FactDot'
import { stateWord } from './meta'
import { runDisabledReason, runVerb } from './runMeta'
import { AddrHost, OpenMark, PENDING_WORD, type RunPending } from './SmartRunRowView'
import { HEAD_MARK, HeadButton } from '../dock/terminal/ItemHead'

export function RunHeadState({
  run,
  pending,
  className,
  onOpenAddress
}: {
  run: SmartRunView
  pending: RunPending | undefined
  className: string
  onOpenAddress: (url: string) => void
}): React.JSX.Element | null {
  if (pending) return <span className={className}>{PENDING_WORD[pending]}</span>
  const word = stateWord(run)
  if (!word) return null
  const tone = `${className} ${word.tone}`
  if (word.address)
    return (
      <button className={`${tone} addr`} data-tip={`Open ${word.address.host}`} onClick={() => onOpenAddress(word.address!.url)}>
        <AddrHost host={word.address.host} />
        <OpenMark />
      </button>
    )
  return (
    <span className={tone}>
      <Facts text={word.text} />
    </span>
  )
}

export interface RunHeadHandlers {
  onRun: () => void
  onStop: () => void
  onRestart: () => void
  onEdit: () => void
}

export function RunHeadButtons({
  run,
  pending,
  runWaiting,
  handlers
}: {
  run: SmartRunView
  pending: RunPending | undefined
  runWaiting?: string | undefined
  handlers: RunHeadHandlers
}): React.JSX.Element {
  const busy = pending != null
  const service = run.service
  const reason = runDisabledReason(run) ?? runWaiting ?? null
  return (
    <>
      {run.status !== 'running' ? (
        <HeadButton label={runVerb(run)} tip={reason} disabled={busy || reason != null} onClick={handlers.onRun}>
          {HEAD_MARK.play}
        </HeadButton>
      ) : (
        <>
          {service && service.state !== 'starting' && (
            <HeadButton label="Restart" disabled={busy} onClick={handlers.onRestart}>
              {HEAD_MARK.restart}
            </HeadButton>
          )}
          <HeadButton label="Stop" disabled={busy} onClick={handlers.onStop}>
            {HEAD_MARK.stop}
          </HeadButton>
        </>
      )}
      <HeadButton label="Edit smart run" last onClick={handlers.onEdit}>
        {HEAD_MARK.edit}
      </HeadButton>
    </>
  )
}
