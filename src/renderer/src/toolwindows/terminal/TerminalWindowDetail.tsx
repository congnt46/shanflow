// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { lazy, Suspense, useState } from 'react'
import type { SmartRunView, TerminalInfo } from '@shared/protocol'
import { TermTitle } from '../../components/dock/terminal/TermTitle'
import { TermViewActions } from '../../components/dock/terminal/TermViewActions'
import { disposeHost } from '../../components/dock/terminal/termHosts'
import { SmartRunMark } from '../../components/smartrun/SmartRunRowView'
import { RunOutput } from '../../components/smartrun/RunOutput'
import { asksFirst } from '../../components/smartrun/runMeta'
import { RunHeadButtons, RunHeadState } from '../../components/smartrun/RunHead'
import { HEAD_MARK, HeadButton, ItemHead } from '../../components/dock/terminal/ItemHead'
import {
  openRunAddressInWindow,
  restartSmartRunInWindow,
  RISK_WAITS,
  runSmartRunInWindow,
  stopSmartRunInWindow
} from './TerminalWindowList'
import { useTerminalWindow } from './terminalWindowState'

const TermViewport = lazy(() => import('../../components/dock/terminal/TermViewport').then((m) => ({ default: m.TermViewport })))

export function TerminalWindowDetail(): React.JSX.Element {
  const shell = useTerminalWindow((s) => (s.sel?.kind === 'shell' ? s.terminals.find((t) => t.terminalId === s.sel?.id) : undefined))
  const run = useTerminalWindow((s) => (s.sel?.kind === 'run' ? s.runs.find((r) => r.id === s.sel?.id) : undefined))
  if (shell) return <ShellDetail key={shell.terminalId} info={shell} />
  if (run) return <RunDetail run={run} />
  return (
    <div className="tw-detail">
      <div className="tw-empty">No terminal open — New terminal opens one in the project</div>
    </div>
  )
}

function ShellDetail({ info }: { info: TerminalInfo }): React.JSX.Element {
  const [src, setSrc] = useState(false)
  const toMain = (kind: 'quote' | 'aside') => (text: string) =>
    void window.api.toMainWindow({ kind, sessionId: info.sessionId, text })
  return (
    <div className={`tw-detail term-detail${info.exit ? ' exited' : ''}`}>
      <ItemHead
        buttons={
          info.exit && (
            <HeadButton
              label="Remove"
              last
              onClick={() => {
                disposeHost(info.terminalId)
                void window.api.closeTerminal(info.terminalId)
              }}
            >
              {HEAD_MARK.trash}
            </HeadButton>
          )
        }
      >
        <TermTitle info={info} onRename={(name) => void window.api.renameTerminal(info.terminalId, name)} />
      </ItemHead>
      <div className="term-stage">
        <Suspense fallback={<div className="term-view" />}>
          <TermViewport terminalId={info.terminalId} />
        </Suspense>
        <TermViewActions info={info} onQuote={toMain('quote')} onAside={toMain('aside')} src={src} onSrc={setSrc} />
      </div>
    </div>
  )
}

function RunDetail({ run }: { run: SmartRunView }): React.JSX.Element {
  const output = useTerminalWindow((s) => s.runOutput[run.id] ?? '')
  const pending = useTerminalWindow((s) => s.pending[run.id])
  const sessionId = useTerminalWindow((s) => s.scope!.sessionId)
  const live = run.status === 'running'
  return (
    <div className="tw-detail term-detail">
      <ItemHead
        buttons={
          <RunHeadButtons
            run={run}
            pending={pending}
            runWaiting={asksFirst(run) ? RISK_WAITS : undefined}
            handlers={{
              onRun: () => runSmartRunInWindow(run),
              onStop: () => stopSmartRunInWindow(run),
              onRestart: () => restartSmartRunInWindow(run),
              onEdit: () => void window.api.toMainWindow({ kind: 'edit-run', sessionId, runId: run.id })
            }}
          />
        }
      >
        <span className="t-ic" aria-hidden="true">
          <SmartRunMark />
        </span>
        <span className="nm">
          <span className="pname">{run.name}</span>
        </span>
        <RunHeadState run={run} pending={pending} className="run-state" onOpenAddress={openRunAddressInWindow} />
      </ItemHead>
      <RunOutput key={run.id} parts={output ? [{ text: output }] : []} live={live} />
    </div>
  )
}
