// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { formatClock } from '@shared/schedule-time'
import { useStore, type ThreadItem, absoluteTime, unsendPhase } from '../../../store'
import { turnRunning } from '../../../store/session-status'
import { Rewind, Mail, Code, RenderedPage, NestDown } from '../../icons'
import { InlineImage } from '../prose/InlineImage'
import { UserBubble } from '../prose/UserBubble'
import { useMentionPeers } from '../prose/renderUserText'
import { scanUserText } from '../prose/userText'
import { splitImageRefs } from '../../lib/user-wire'
import { quotesAsMarkdown } from '../prose/UserQuote'
import { foldTokens } from '../prose/userTokens'
import { MarkdownText } from '../MarkdownText'
import { FileChip } from '../../lib/FileChip'
import { IconCopyButton } from '../prose/CopyButton'
import { useMagnify } from '../hooks/useMagnify'
import { replySuffix } from '../reply-label'
import { ScheduledFrame } from './ScheduledFrame'
import { trace } from '../../lib/trace'
import { FactDot, Facts } from '../../lib/FactDot'
import { docZoom, layoutRect } from '../../../fontScale'
import { RewindConfirm, type PopAt } from './RewindConfirm'
import { PromptTime } from './PromptTime'
import { useThreadSession } from '../thread-engine'
import type { NextReply } from './next-step'
import { parseFixMessage } from '@shared/code-review'
import { FixBody } from '../review/FixBubble'

const log = trace('thread')

type UserItem = Extract<ThreadItem, { role: 'user' }>

const fromMsg = (item: UserItem): boolean => !!item.from && item.nest?.kind !== 'scheduled'

const userTurnClass = (item: UserItem, unsend: string | undefined): string =>
  ['turn user-turn', fromMsg(item) && 'from-msg', unsend].filter(Boolean).join(' ')

function FromTag({ item }: { item: UserItem }) {
  if (item.nest?.kind === 'scheduled') return <ScheduledFrame nest={item.nest} at={item.at} />
  if (item.nest?.kind === 'brief') return <StartedBy parentId={item.nest.parentId} parentTitle={item.nest.parentTitle} at={item.at} />
  if (!item.from) return null
  return (
    <div className="from-tag">
      <Mail />{' '}
      <span>
        Message from “{item.from.title}”
        {item.from.project && (
          <>
            <FactDot />
            {item.from.project}
          </>
        )}
        <Facts text={replySuffix(item.needsResponse)} />
      </span>
    </div>
  )
}

function StartedBy({ parentId, parentTitle, at }: { parentId: string; parentTitle: string; at?: number | undefined }) {
  const parent = useStore((s) => s.sessions.find((x) => x.id === parentId))
  const openSession = useStore((s) => s.openSession)
  const name = parent?.title ?? parentTitle
  return (
    <div className="from-tag brief">
      <NestDown />
      <span>
        Started by{' '}
        {parent ? (
          <button type="button" data-tip={`Open “${name}”`} onClick={() => void openSession(parentId)}>
            {name}
          </button>
        ) : (
          name
        )}
        {at !== undefined && (
          <span data-tip={absoluteTime(at)}>
            <FactDot />
            {formatClock(at)}
          </span>
        )}
      </span>
    </div>
  )
}

function ViewToggle({ markdown, onToggle }: { markdown: boolean; onToggle: () => void }) {
  const label = markdown ? 'View raw Markdown' : 'View formatted'
  return (
    <span className="ta-group">
      <button className="ta-btn" onClick={onToggle} aria-pressed={markdown} aria-label={label} data-tip={label}>
        {markdown ? <Code /> : <RenderedPage />}
      </button>
    </span>
  )
}

function confirmAt(btn: Element): PopAt {
  const r = layoutRect(btn.closest('.user-turn')!.querySelector('.prompt-block')!)
  return { top: r.bottom + 6, right: innerWidth / docZoom() - r.right }
}

interface ViewState {
  markdown: boolean
  onToggle: () => void
}

function TurnActions({ item, view }: { item: UserItem; view: ViewState | undefined }) {
  const rewindTo = useStore((s) => s.rewindTo)
  const sid = useThreadSession()
  const running = useStore((s) => turnRunning(s, sid))
  const asked = useStore((s) => s.rewindAsk === item.id)
  const [rwAt, setRwAt] = useState<PopAt | null>(null)
  const rwBtn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!asked) return
    useStore.getState().askRewind(null)
    rwBtn.current!.closest('.user-turn')!.scrollIntoView({ block: 'nearest' })
    requestAnimationFrame(() => setRwAt(confirmAt(rwBtn.current!)))
  }, [asked])
  return (
    <div className="prompt-acts">
      {item.at && <PromptTime at={item.at} />}
      <span className={`ta-group${running ? ' held' : ''}${rwAt ? ' show' : ''}`}>
        <IconCopyButton
          className="ta-btn"
          label="Copy prompt"
          tip="Copy prompt"
          getText={() => item.text}
        />
        {item.checkpointUuid && (
          <button
            ref={rwBtn}
            className="ta-btn"
            onClick={(e) => {
              const at = confirmAt(e.currentTarget)
              setRwAt((open) => (open ? null : at))
            }}
            aria-label="Rewind to here"
            aria-haspopup="dialog"
            aria-expanded={!!rwAt}
            data-tip="Rewind to here"
          >
            <Rewind />
          </button>
        )}
      </span>
      {view && <ViewToggle {...view} />}
      {rwAt && (
        <RewindConfirm
          sid={sid}
          item={item}
          anchor={rwBtn}
          at={rwAt}
          onClose={() => setRwAt(null)}
          onRewind={(restore) => {
            setRwAt(null)
            log('rewind-to', { id: item.id, restore: !!restore })
            void rewindTo(sid, item.id, restore)
          }}
        />
      )}
    </div>
  )
}

function NextReplyBody({ reply }: { reply: NextReply }) {
  return (
    <>
      <div className="nq">
        <span className="t">{reply.step.ask}</span>
        <span>{reply.step.recap}</span>
      </div>
      <div className="nq-a">{reply.label}</div>
    </>
  )
}

const formatsWhole = (item: UserItem, text: string, folds: number, peers: ReadonlyMap<string, string>): boolean =>
  !item.doc && !folds && scanUserText(text, peers, item.terminalOutput ?? []).every((m) => m.kind === 'url')

function specialBody(item: UserItem, reply: NextReply | undefined): { cls: string; body: ReactNode } | undefined {
  if (reply) return { cls: ' is-next', body: <NextReplyBody reply={reply} /> }
  const fix = parseFixMessage(item.text)
  return fix && { cls: ' is-fix', body: <FixBody head={fix.head} /> }
}

export const UserTurn = memo(function UserTurn({ item, reply }: { item: UserItem; reply?: NextReply | undefined }) {
  const magnify = useMagnify('user', () => item.text, () => item.id)
  const unsend = useStore((s) => unsendPhase(s, item.id))
  const peers = useMentionPeers()
  const { paths, rest } = splitImageRefs(item.text)
  const sent = item.images ?? []
  const { text, tokens } = foldTokens(rest, sent, item.pastedSizes)
  const [markdown, setMarkdown] = useState(() => formatsWhole(item, text, tokens.length, peers))
  const imgs = [
    ...sent.map((src) => ({ src })),
    ...paths.slice(sent.length).map((path) => ({ path }))
  ]

  const bubble = !!text || !imgs.length
  const special = specialBody(item, reply)
  return (
    <div
      className={userTurnClass(item, unsend)}
      data-turn-id={item.id}
    >
      <div className="utwrap">
        <FromTag item={item} />
        <div className="ub-row">
          <div className="prompt-block">
            {!!imgs.length && (
              <div className="pc-imgs">
                {imgs.map((im, i) => (
                  <InlineImage key={i} {...im} />
                ))}
              </div>
            )}
            {!!item.attachedFiles?.length && (
              <div className="attachments file-chips">
                {item.attachedFiles.map((name, i) => (
                  <FileChip key={i} name={name} />
                ))}
              </div>
            )}
            {bubble && (
              <div className="ub-anchor">
                <div className={`user-bubble${special ? special.cls : markdown ? ' md' : ''}`} {...magnify}>
                  {item.title && <div className="ub-title">{item.title}</div>}
                  {special ? (
                    special.body
                  ) : markdown ? (
                    <MarkdownText text={quotesAsMarkdown(rest)} />
                  ) : (
                    <UserBubble text={text} terminals={item.terminalOutput} doc={item.doc} tokens={tokens} />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
        <TurnActions
          item={item}
          view={
            text && !special
              ? {
                  markdown,
                  onToggle: () => {
                    log('user-view', { id: item.id, to: markdown ? 'raw' : 'markdown' })
                    setMarkdown((v) => !v)
                  }
                }
              : undefined
          }
        />
      </div>
    </div>
  )
},
(prev, next) => prev.item === next.item && prev.reply?.label === next.reply?.label)
