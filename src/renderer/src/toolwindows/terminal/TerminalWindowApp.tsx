// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { ToolScope } from '@shared/protocol'
import { ToolWindowFrame } from '../ToolWindowFrame'
import { useToolPush } from '../toolPush'
import { pressed } from '../toolKeys'
import { applyTerminalPush, useTerminalWindow } from './terminalWindowState'
import { TerminalWindowList } from './TerminalWindowList'
import { TerminalWindowDetail } from './TerminalWindowDetail'
import { DragEdge } from '../../components/lib/placement/DragEdge'
import { TERM_COL_MAX, TERM_COL_MIN, TERM_COL_OPEN } from '../../components/dock/terminal/termCol'
import { docZoom } from '../../fontScale'
import './terminal-window.css'

export function TerminalWindowApp({ scope }: { scope: ToolScope | null }): React.JSX.Element {
  useToolPush(applyTerminalPush)
  const projectName = useTerminalWindow((s) => s.projectName)
  const [colW, setColW] = useState(TERM_COL_OPEN)
  const split = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!pressed('rail.terminal', e)) return
      e.preventDefault()
      void window.api.pressToolWindow('terminal')
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <ToolWindowFrame
      tool="terminal"
      scope={scope}
      offered={['float', 'dock', 'full']}
      title={
        <>
          Terminal{projectName && <span className="tw-proj"> — {projectName}</span>}
        </>
      }
    >
      <div ref={split} className="tw-split" style={{ '--term-col-w': `${colW}px` } as React.CSSProperties}>
        <TerminalWindowList />
        <TerminalWindowDetail />
        <DragEdge
          side="right"
          className="tw-col-edge"
          label="Resize the list"
          min={() => TERM_COL_MIN}
          max={() => TERM_COL_MAX}
          width={() => (split.current?.querySelector('.tw-list')?.getBoundingClientRect().width ?? colW * docZoom()) / docZoom()}
          set={(px) => setColW(px ?? TERM_COL_OPEN)}
        />
      </div>
    </ToolWindowFrame>
  )
}
