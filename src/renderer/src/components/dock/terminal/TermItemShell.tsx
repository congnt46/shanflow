// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import { useStore } from '../../../store'
import { overlayAbove } from '../../../store/surface-ladder'
import { PlacementShell } from '../../lib/placement/PlacementShell'
import type { InWindowPlacement } from '../../lib/placement/mode'
import { ItemHead } from './ItemHead'
import { TermListToggle } from './TermListBody'
import { useTermSwitcher } from './TermSwitcher'
import { focusComposer, TERMINAL_MODES } from './terminalTool'

export interface TermItemShellProps {
  placement: InWindowPlacement
  wide: boolean
  aside?: ReactNode
  className: string
  name: ReactNode
  state: ReactNode
  buttons: ReactNode
  shell?: boolean
  asking?: boolean
  children: ReactNode
}

export function TermItemShell(p: TermItemShellProps): React.JSX.Element {
  const { placement, wide } = p
  const placeTerminal = useStore((s) => s.placeTerminal)
  const backToTermList = useStore((s) => s.backToTermList)
  const closeTerminalTool = useStore((s) => s.closeTerminalTool)
  const listPlacement = placement === 'full' || placement === 'bottom' ? placement : null
  const listOff = useStore((s) => (listPlacement ? !!s.termListOff[listPlacement] : false))
  const sw = useTermSwitcher(p.name, !wide || listOff, wide)
  const way = wide ? wideHead(p, sw.title, listPlacement, listOff) : narrowHead(p, sw.title, backToTermList)
  const popover = placement === 'popover'

  return (
    <PlacementShell
      overlayAbove={() => !!p.asking || overlayAbove(useStore.getState())}
      className={`term-detail ${wide ? 'wide' : 'narrow'} ${p.className}`}
      placement={placement}
      allowedModes={TERMINAL_MODES}
      onPlacement={placeTerminal}
      widthTool="terminal"
      draggable
      resizable
      label="Terminal"
      {...way}
      dockFocusRing
      onDockEscape={focusComposer}
      contentOwnsEscape={!!p.shell}
      onClose={popover ? backToTermList : closeTerminalTool}
      closeTitle={popover ? 'Back to Terminal' : 'Close'}
      closeInDock
    >
      {p.children}
      {sw.menu}
    </PlacementShell>
  )
}

function narrowHead(p: TermItemShellProps, title: ReactNode, back: () => void) {
  return {
    title,
    ...(p.placement === 'popover' ? {} : { backTitle: 'Terminal', onBack: back }),
    itemHead: (p.state || p.buttons) && <ItemHead buttons={p.buttons}>{p.state}</ItemHead>
  }
}

function wideHead(p: TermItemShellProps, title: ReactNode, listPlacement: 'full' | 'bottom' | null, listOff: boolean) {
  return {
    title: (
      <>
        {listPlacement && listOff && <TermListToggle placement={listPlacement} />}
        {title}
        {p.state}
      </>
    ),
    actions: p.buttons && (
      <>
        <span className="ih-acts">{p.buttons}</span>
        <span className="ih-fw" />
      </>
    ),
    aside: listOff ? undefined : p.aside
  }
}
