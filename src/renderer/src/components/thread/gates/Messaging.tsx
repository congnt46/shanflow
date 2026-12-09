// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { FamilyRelation } from '@shared/protocol'
import { formatClock } from '@shared/schedule-time'
import type { ThreadItem } from '../../../store'
import { absoluteTime, useStore } from '../../../store'
import { SentPlane } from '../../icons'
import { copyText } from '../../lib/clipboard'
import { FactDot } from '../../lib/FactDot'
import { MarkdownText } from '../MarkdownText'
import { useClampOverflow } from '../../lib/useClampOverflow'
import { DcHead, DcRecord, DecisionCard, withInlineCode } from './DecisionCard'

type SentItem = Extract<ThreadItem, { role: 'sent' }>
type ActionItem = Extract<ThreadItem, { role: 'action' }>
type BlockedItem = Extract<ThreadItem, { role: 'blocked' }>

interface Receipt {
  targetTitle: string
  title?: string | undefined
  queued: boolean
  at?: number | undefined
  declined?: boolean | undefined
  trusted?: boolean | undefined
  relation?: FamilyRelation | undefined
  body?: string | undefined
}

export function SentRow({ item }: { item: SentItem }) {
  return <SentRecord receipt={item} />
}

export function SendReceipt({ item }: { item: ActionItem }) {
  const { card, send, sent } = item
  const recipient = card.recipient ?? card.subtitle
  const named = useStore((s) => s.sessions.find((x) => x.id === recipient)?.title)
  if (!send && card.resultLabel !== 'sent' && card.resultLabel !== 'queued') return null
  return (
    <SentRecord
      receipt={{
        targetTitle: send?.targetTitle ?? named ?? recipient,
        title: card.headline,
        queued: send?.queued ?? card.resultLabel === 'queued',
        at: send?.at ?? sent?.at,
        declined: send?.declined,
        trusted: send ? send.trusted : sent?.trusted,
        relation: send ? send.relation : sent?.relation,
        body: item.output.trim() || undefined
      }}
    />
  )
}

function openTrust(): void {
  const pill = document.querySelector<HTMLButtonElement>('.trust-pill')
  if (pill?.getAttribute('aria-expanded') !== 'true') pill?.click()
}

const FAMILY_WHY = 'Nested sessions message without a confirm'

function RouteWord({ trusted, relation }: Pick<Receipt, 'trusted' | 'relation'>) {
  if (relation)
    return (
      <span className="rel" data-tip={FAMILY_WHY}>
        {relation}
      </span>
    )
  if (!trusted) return null
  const why = 'Trusted this session'
  return (
    <button type="button" className="sent-trust" data-tip={why} aria-label={why} onClick={openTrust}>
      trusted
    </button>
  )
}

export function SentStandIn({ targetTitle, title, body }: Pick<Receipt, 'targetTitle' | 'title' | 'body'>) {
  return <SentRecord receipt={{ targetTitle, title, body, queued: false }} standIn />
}

function SentRecord({ receipt, standIn }: { receipt: Receipt; standIn?: boolean }) {
  const { targetTitle, title, queued, at, declined, trusted, relation, body } = receipt
  const key = openKey(targetTitle, title)
  const [open, setOpen] = useState(() => openedOnSend.has(key))
  useEffect(() => {
    if (!standIn) openedOnSend.delete(key)
  }, [key, standIn])
  return (
    <div className="act sent">
      <div className="act-h">
        <SentPlane />
        <span className="act-verb">Sent to</span>
        <span className="act-target obj">{targetTitle}</span>
        <span className="act-status">
          <RouteWord trusted={trusted} relation={relation} />
          {declined ? (
            <span className="act-stat sent-declined">declined</span>
          ) : (
            queued && <span className="act-stat">queued</span>
          )}
          {at !== undefined && (
            <span className="act-stat" data-tip={absoluteTime(at)}>
              {formatClock(at)}
            </span>
          )}
        </span>
      </div>
      {(title || body) && <SentMessage title={title} body={body} open={open} onToggle={() => setOpen(!open)} />}
    </div>
  )
}

const openedOnSend = new Set<string>()

const openKey = (targetTitle: string, title: string | undefined): string => `${targetTitle}\n${title ?? ''}`

export function keepOpenOnSend(targetTitle: string, title: string | undefined): void {
  openedOnSend.add(openKey(targetTitle, title))
}

interface SentMessageProps {
  title?: string | undefined
  body?: string | undefined
  open: boolean
  onToggle: () => void
}

export function SentMessage({ title, body, open, onToggle }: SentMessageProps) {
  return (
    <div className="sent-msg">
      {title && <div className="sent-title">{title}</div>}
      {body && <SentBody body={body} open={open} onToggle={onToggle} />}
    </div>
  )
}

function SentBody({ body, open, onToggle }: { body: string; open: boolean; onToggle: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const overflows = useClampOverflow(ref, body)
  return (
    <>
      <div ref={ref} className={open ? 'sent-body' : 'sent-body clamped'}>
        <MarkdownText text={body} />
      </div>
      {overflows && (
        <button type="button" className="sent-more" aria-expanded={open} onClick={onToggle}>
          {open ? 'Show less' : 'Show more'}
        </button>
      )}
    </>
  )
}

export function BlockedCard({ item }: { item: BlockedItem }) {
  const [dismissed, setDismissed] = useState(false)
  if (dismissed)
    return (
      <DcRecord kind="send">
        Not sent
        <FactDot />
        <b>{item.targetTitle}</b> closed
      </DcRecord>
    )
  return (
    <DecisionCard tone="msg danger" className="msgcard blocked" aria-label="That session closed">
      <DcHead kind="closed" after={<span className="aside">can’t send</span>}>
        “{item.targetTitle}” closed
      </DcHead>
      <div className="dc-note">It closed before you sent. Nothing went out.</div>
      <div className="dc-quote void">{withInlineCode(item.body)}</div>
      <div className="dc-acts">
        <button className="dc-btn" onClick={() => copyText(item.body)}>
          Copy draft
        </button>
        <button className="dc-btn" onClick={() => setDismissed(true)}>
          Dismiss
        </button>
      </div>
    </DecisionCard>
  )
}
