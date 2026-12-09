// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import { useStore } from '../../../store'
import { isShell, termShown } from '../../../store/term-items'
import { useItemSwitcher } from '../../lib/placement/ItemSwitcher'
import { focusHost } from './termHosts'
import { TermListBody } from './TermListBody'

function focusShell(): boolean {
  const shown = termShown(useStore.getState())
  return !!shown && isShell(shown) && focusHost(shown.terminalId)
}

export function useTermSwitcher(name: ReactNode, on: boolean, wide: boolean): { title: ReactNode; menu: ReactNode } {
  const colW = useStore((s) => s.termColW)
  return useItemSwitcher(name, on, {
    rows: '.term-row, .srun-row',
    current: '[aria-current]',
    body: () => <TermListBody />,
    wideWidth: wide ? colW : undefined,
    afterPick: focusShell
  })
}
