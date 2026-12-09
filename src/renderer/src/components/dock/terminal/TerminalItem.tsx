// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { lazy, Suspense, useRef, useState, type ReactNode } from 'react'
import type { TerminalInfo } from '@shared/protocol'
import { useStore } from '../../../store'
import type { InWindowPlacement } from '../../lib/placement/mode'
import { Facts } from '../../lib/FactDot'
import { useKill } from './KillConfirm'
import { exitLabel, termHandle } from './termHosts'
import { TermFind } from './TermFind'
import { TermViewActions } from './TermViewActions'
import { HEAD_MARK, HeadButton } from './ItemHead'
import { TermItemShell } from './TermItemShell'
import { WorktreeTag } from './WorktreeTag'

const TermViewport = lazy(() => import('./TermViewport').then((m) => ({ default: m.TermViewport })))

const VA_SRC_KEY = 'va.src.terminal'

function loadVaSrc(): boolean {
  try {
    return localStorage.getItem(VA_SRC_KEY) === '1'
  } catch {
    return false
  }
}
function saveVaSrc(v: boolean): void {
  try {
    localStorage.setItem(VA_SRC_KEY, v ? '1' : '0')
  } catch {
  }
}

function InAppViewActions({ info }: { info: TerminalInfo }): React.JSX.Element {
  const quoteToComposer = useStore((s) => s.quoteToComposer)
  const seedAsideAttach = useStore((s) => s.seedAsideAttach)
  const [src, setSrc] = useState(loadVaSrc)
  return (
    <TermViewActions
      info={info}
      onQuote={quoteToComposer}
      onAside={seedAsideAttach}
      src={src}
      onSrc={(v) => {
        setSrc(v)
        saveVaSrc(v)
      }}
    />
  )
}

export function TerminalItem({
  placement,
  wide,
  info,
  aside
}: {
  placement: InWindowPlacement
  wide: boolean
  info: TerminalInfo
  aside?: ReactNode
}): React.JSX.Element {
  const kill = useKill(info)
  const stage = useRef<HTMLDivElement>(null)
  const { exit } = info
  const crashed = exit?.code != null && exit.code !== 0

  return (
    <TermItemShell
      placement={placement}
      wide={wide}
      aside={aside}
      className={exit ? 'exited' : ''}
      shell
      asking={kill.asking}
      name={
        <span className="nm">
          <span className="pname">{info.name}</span>
          <WorktreeTag name={info.worktree} bare={info.worktree === info.name} />
        </span>
      }
      state={
        exit && (
          <span className={`exit-tag${crashed ? ' crash' : ''}`}>
            <Facts text={exitLabel(exit.code)} />
          </span>
        )
      }
      buttons={
        exit && (
          <HeadButton label="Remove" last onClick={() => void kill.ask()}>
            {HEAD_MARK.trash}
          </HeadButton>
        )
      }
    >
      <div className="term-stage" ref={stage}>
        <Suspense fallback={<div className="term-view" />}>
          <TermViewport terminalId={info.terminalId} />
        </Suspense>
        <TermFind key={info.terminalId} stage={stage} terminal={() => termHandle(info.terminalId)} />
        <InAppViewActions info={info} />
      </div>
      {kill.sheet}
    </TermItemShell>
  )
}
