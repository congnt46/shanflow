// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { SendCheckIn } from '@shared/protocol'
import type { ThreadItem } from '../../../store'
import { useStore } from '../../../store'
import { replySuffix } from '../reply-label'
import { FactDot, Facts } from '../../lib/FactDot'
import { UnattendedLine } from './UnattendedLine'
import { useOwnProjectId } from './useOwnProjectId'
import { DcHead, DcRecord, DecisionCard } from './DecisionCard'
import { keepOpenOnSend, SentMessage, SentStandIn } from './Messaging'
import { keyTip } from './approval-copy'
import { cardChoice, cardKeys } from './card-keys'

type ConfirmItem = Extract<ThreadItem, { role: 'confirm' }>

export function SendConfirm({ item }: { item: ConfirmItem }) {
  const answer = useStore((s) => s.answerSendConfirm)
  const ownProjectId = useOwnProjectId()
  const [trust, setTrust] = useState(false)
  const [open, setOpen] = useState(false)
  const pending = item.status === 'pending'
  if (item.status === 'sent') return <SentStandIn targetTitle={item.targetTitle} title={item.title} body={item.body} />

  if (!pending)
    return (
      <DcRecord kind="send">
        Not sent
        <FactDot />
        <b>{item.targetTitle}</b>
      </DcRecord>
    )

  const where = item.projectId === ownProjectId ? 'this project' : item.projectName
  const sub = `${where}${replySuffix(item.needsResponse)}`.replace(/^ · /, '')
  return (
    <DecisionCard tone="msg" className="send-confirm" aria-label="Send to another session" {...cardKeys()}>
      <DcHead
        kind="send"
        after={
          sub && (
            <span className="sub">
              <Facts text={sub} />
            </span>
          )
        }
      >
        Send to “{item.targetTitle}”?
      </DcHead>
      <SentMessage title={item.title} body={item.body} open={open} onToggle={() => setOpen(!open)} />
      {!item.checkIn && !item.mentioned && (
        <label
          className="dc-check send-trust"
          data-tip="This target, this session"
        >
          <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} />
          Don’t ask again this session for {item.targetTitle}
        </label>
      )}
      {item.mentioned && (
        <div className="dc-note nonbypass">{`You addressed #${item.mentioned} this turn. The agent is sending to ${item.targetTitle}.`}</div>
      )}
      <ConfirmFoot item={item} />
      <UnattendedLine requestId={item.requestId} safe="Not sent" />
      <div className="dc-acts">
        <button
          className="dc-btn primary"
          {...cardChoice(1)}
          onClick={() => {
            if (open) keepOpenOnSend(item.targetTitle, item.title)
            answer(item.requestId, true, trust)
          }}
          {...keyTip(1, 'Send')}
        >
          Send
        </button>
        <button
          className="dc-btn"
          {...cardChoice(2, 'safe')}
          onClick={() => answer(item.requestId, false)}
          {...keyTip(2, 'Cancel')}
        >
          Cancel
        </button>
      </div>
    </DecisionCard>
  )
}

function checkInText(c: SendCheckIn, targetTitle: string): string {
  return c.reason === 'loop'
    ? `Check-in: ${c.count} messages in a row between sessions without you.`
    : `Check-in: message ${c.count} to ${targetTitle} in this turn.`
}

function ConfirmFoot({ item }: { item: ConfirmItem }) {
  if (!item.checkIn) return null
  return (
    <div
      className="dc-note nonbypass"
      data-tip="Pauses when sessions keep messaging"
    >
      {checkInText(item.checkIn, item.targetTitle)}
    </div>
  )
}
