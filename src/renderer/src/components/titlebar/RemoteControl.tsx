// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef } from 'react'
import type { RemoteSyncReason, RemoteSyncStatus } from '@shared/protocol'
import { capsOf } from '@shared/engines'
import { useStore } from '../../store'
import { sessionEngineOf } from '../../store/context-window'
import { remoteStatusOf } from '../../store/remote-status'
import { useCopyFeedback } from '../lib/clipboard'
import { QrMark } from '../lib/QrMark'
import { Check, Copy } from '../icons'
import { CodexPairing } from './CodexPairing'

const PhoneGlyph = ({ className }: { className?: string }): React.JSX.Element => (
  <svg
    className={className}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="4" y="1.6" width="8" height="12.8" rx="1.8" />
    <path d="M6.6 12.4h2.8" />
  </svg>
)
const ExtGlyph = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5}>
    <path d="M4 12L12 4M12 4H7M12 4V9" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const READINGS: Record<RemoteSyncReason, string> = {
  stopped: 'Phone control ended.',
  superseded: 'Another device took over.',
  'jwt-expired': 'Phone control ended.',
  'creds-untrusted': 'This device isn’t trusted for your account yet.',
  'creds-stale-login': 'Sign in to your Claude account, then flip this on again.',
  'creds-invalid': 'Phone control ended.',
  'not-entitled': 'Claude hasn’t enabled phone control for your account yet.',
  'no-token': 'Sign in to your Claude account, then flip this on again.',
  network: 'Can’t reach Claude — check your connection.',
  'engine-unsupported': 'Phone control isn’t available for this session.',
  'chatgpt-sign-in': 'Phone control needs a ChatGPT sign-in for Codex.',
  'policy-disabled': 'Your organization has turned off phone control.',
  'codex-unavailable': 'Codex couldn’t start phone control. Try again.',
  'command-refused': 'Phone control didn’t turn on. Try again.'
}

const CODEX_READINGS: Partial<Record<RemoteSyncReason, string>> = {
  network: 'Can’t reach ChatGPT — check your connection.',
  stopped: 'Phone control ended.'
}

const AGY_READINGS: Partial<Record<RemoteSyncReason, string>> = {
  'engine-unsupported': 'This Antigravity sign-in can’t share sessions. It needs a Google account.',
  'command-refused': 'Antigravity didn’t turn on phone control. Try again.',
  stopped: 'Phone control ended.'
}
const AGY_DISCLOSURE = 'Sends this conversation to Antigravity on the web, so you can follow and reply from your phone. Needs the same Google account.'
const AGY_LINK = 'Open this link on your phone, signed in to the same Google account.'
const AGY_NO_LINK = 'Open Antigravity on the web on your phone, signed in to the same Google account.'

function reading(status: RemoteSyncStatus, agy: boolean): string {
  const reason = status.reason ?? 'stopped'
  const over = status.scope === 'machine' ? CODEX_READINGS : agy ? AGY_READINGS : {}
  return over[reason] ?? READINGS[reason]
}

function note(status: RemoteSyncStatus, agy: boolean): string | null {
  if (status.state === 'connecting') return 'Connecting…'
  if (status.state === 'reconnecting') return 'Reconnecting…'
  if (status.state === 'error') return reading(status, agy)
  if (agy) return status.state === 'off' ? AGY_DISCLOSURE : status.url ? AGY_LINK : AGY_NO_LINK
  if (status.view === 'resumed') return 'Picked up where you left off.'
  if (status.view === 'fresh')
    return 'Started a fresh view on your phone — nothing was lost from this session.'
  return null
}

export function RemoteSwitch({ sessionId }: { sessionId: string }): React.JSX.Element {
  const status = useStore((s) => remoteStatusOf(s, sessionId))
  const machine = status.scope === 'machine'
  const agy = useStore((s) => capsOf(sessionEngineOf(s, sessionId)).remote === 'session-command')
  const noChatGpt = useStore((s) => {
    const account = s.engineAuth.codex?.account
    return machine && account !== undefined && account !== 'chatgpt'
  })
  const start = useStore((s) => s.startRemoteSync)
  const stop = useStore((s) => s.stopRemoteSync)
  const focus = useStore((s) => s.remoteFocus)
  const focused = useStore((s) => s.remoteFocused)
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!focus) return
    ref.current!.scrollIntoView({ block: 'nearest' })
    ref.current!.focus()
    focused()
  }, [focus, focused])
  const checked = status.state !== 'off' && (machine || status.state !== 'error')
  const on = status.state === 'connected'
  const line = note(status, agy)
  return (
    <>
      <div className={`dtl-row rc${on ? ' on' : ''}`}>
        <PhoneGlyph className="g" />
        <span className="t">Remote control</span>
        <span className="end">
          <button
            ref={ref}
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label="Remote control"
            data-tip={on ? 'Connected' : undefined}
            className={`switch${checked ? ' on' : ''}`}
            disabled={status.state === 'off' && noChatGpt}
            onClick={() => void (checked ? stop(sessionId) : start(sessionId))}
          >
            <i />
          </button>
        </span>
      </div>
      {line && <p className="dtl-note">{line}</p>}
      {on && machine && <CodexPairing status={status} />}
      {on && !machine && status.url && <LinkRow url={status.url} qr={agy} />}
    </>
  )
}

function LinkRow({ url, qr }: { url: string; qr: boolean }): React.JSX.Element {
  const { copied, copy } = useCopyFeedback(() => url)
  return (
    <>
      <div className="dtl-rc-more">
        <span className="dtl-rc-url">
          <span className="u">{url}</span>
          <a href={url} target="_blank" rel="noreferrer" data-tip="Open in browser" aria-label="Open in browser">
            <ExtGlyph />
          </a>
          <button type="button" className={copied ? 'flash' : undefined} data-tip="Copy link" aria-label="Copy link" onClick={copy}>
            {copied ? <Check /> : <Copy />}
          </button>
        </span>
      </div>
      {qr && (
        <div className="dtl-rc-more dtl-rc-qr">
          <QrMark text={url} />
        </div>
      )}
    </>
  )
}

export function RemoteControl(): React.JSX.Element | null {
  const sid = useStore((s) => s.activeId)
  const connected = useStore((s) => remoteStatusOf(s, s.activeId).state === 'connected')
  const seed = useStore((s) => s.seedRemoteSync)
  const open = useStore((s) => s.openRemoteControl)
  useEffect(() => {
    if (sid) void seed(sid)
  }, [sid, seed])
  if (!connected) return null
  return (
    <span className="tb-phone-wrap no-drag">
      <button
        className="tb-phone on"
        aria-label="Remote control — connected. Open Details"
        data-tip="Remote control"
        onClick={open}
      >
        <PhoneGlyph />
      </button>
    </span>
  )
}
