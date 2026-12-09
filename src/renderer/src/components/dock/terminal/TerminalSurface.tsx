// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InWindowPlacement } from '../../lib/placement/mode'
import { useRef } from 'react'
import { useStore } from '../../../store'
import { isShell, termFirst, termShown } from '../../../store/term-items'
import { toolInWindow } from '../../../store/tool-scope'
import type { TermListPlacement } from '../../../store/slices/term-layout'
import { TERM_COL_MAX, TERM_COL_MIN } from './termCol'
import { docZoom } from '../../../fontScale'
import { PlacementShell } from '../../lib/placement/PlacementShell'
import { DragEdge } from '../../lib/placement/DragEdge'
import { RunItem } from './RunItem'
import { TerminalItem } from './TerminalItem'
import { TermBottomFrame } from './TermBottomFrame'
import { TermListBody, TermListToggle } from './TermListBody'
import { focusComposer, TERMINAL_MODES } from './terminalTool'
import './termHostsMain'

export function TerminalSurface({ placement }: { placement: InWindowPlacement }): React.JSX.Element | null {
  const inWindow = useStore((s) => toolInWindow(s, 'terminal'))
  if (inWindow) return null
  if (placement === 'bottom') return <TermBottomFrame>{(wide) => <TermBox placement="bottom" wide={wide} />}</TermBottomFrame>
  return <TermBox placement={placement} wide={placement === 'full'} />
}

function TermBox({ placement, wide }: { placement: InWindowPlacement; wide: boolean }): React.JSX.Element {
  const pop = useStore((s) => s.termPop)
  const shown = useStore(termShown)
  const first = useStore(termFirst)
  if (placement === 'dock' && pop) return <TerminalList placement="dock" />
  const item = shown ?? (wide ? first : null)
  const aside = wide ? <TermListColumn placement={placement === 'bottom' ? 'bottom' : 'full'} /> : undefined
  if (item && isShell(item)) return <TerminalItem placement={placement} wide={wide} info={item} aside={aside} />
  if (item) return <RunItem placement={placement} wide={wide} run={item} aside={aside} />
  if (wide) return <NothingOpen placement={placement} aside={aside} />
  return <TerminalList placement={placement} />
}

function TerminalList({ placement }: { placement: InWindowPlacement }): React.JSX.Element {
  const placeTerminal = useStore((s) => s.placeTerminal)
  const closeTerminalTool = useStore((s) => s.closeTerminalTool)
  return (
    <PlacementShell
      className="term-list-box"
      placement={placement}
      allowedModes={TERMINAL_MODES}
      onPlacement={placeTerminal}
      widthTool="terminal"
      label="Terminal"
      title={<span className="nm">Terminal</span>}
      onDockEscape={focusComposer}
      closeInDock
      onClose={closeTerminalTool}
      closeTitle="Close"
    >
      <TermListBody />
    </PlacementShell>
  )
}

function TermListColumn({ placement }: { placement: TermListPlacement }): React.JSX.Element {
  const colW = useStore((s) => s.termColW)
  const setColW = useStore((s) => s.setTermColW)
  const ref = useRef<HTMLElement>(null)
  return (
    <aside ref={ref} className="term-col" aria-label="Terminal list" style={{ '--term-col-w': `${colW}px` } as React.CSSProperties}>
      <div className="ladder-head dock">
        <TermListToggle placement={placement} />
        <span className="nm">Terminal</span>
      </div>
      <TermListBody />
      <DragEdge
        side="right"
        className="term-col-edge"
        label="Resize the list"
        min={() => TERM_COL_MIN}
        max={() => TERM_COL_MAX}
        width={() => (ref.current?.getBoundingClientRect().width ?? colW * docZoom()) / docZoom()}
        set={setColW}
      />
    </aside>
  )
}

function NothingOpen({ placement, aside }: { placement: InWindowPlacement; aside: React.ReactNode }): React.JSX.Element {
  const placeTerminal = useStore((s) => s.placeTerminal)
  const closeTerminalTool = useStore((s) => s.closeTerminalTool)
  return (
    <PlacementShell
      className="term-detail wide"
      placement={placement}
      allowedModes={TERMINAL_MODES}
      onPlacement={placeTerminal}
      label="Terminal"
      title={null}
      aside={aside}
      onDockEscape={focusComposer}
      closeInDock
      onClose={closeTerminalTool}
      closeTitle="Close"
    >
      <div className="term-none">No terminal open — New terminal opens one</div>
    </PlacementShell>
  )
}
