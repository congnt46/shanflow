// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { KeyboardEvent } from 'react'
import { isBareCommand } from '@shared/slash-commands'
import { isCmdOrCtrl, keyLetter } from '../lib/keyboard'
import { menuLen, type Menu } from './MenuPopover'
import type { RichInputHandle } from './RichInput'

type Press = KeyboardEvent<HTMLDivElement>

export interface ComposerKeys {
  rich: { current: RichInputHandle | null }
  menu: Menu
  hi: number
  setHi(n: (h: number) => number): void
  selectItem(i: number, complete?: boolean): void
  closeMenu(): void
  history: { navHistory(dir: number): boolean; atLive(): boolean }
  undoRestore(): boolean
  sendOrQueue(): void
  steer(): void
}

const plain = (e: Press): boolean => !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey

function typedBareCommand(menu: Menu, hi: number): boolean {
  if (menu?.kind !== 'slash') return false
  const it = menu.items[hi]
  return it?.kind === 'command' && it.name === menu.query && isBareCommand(`/${it.name}`)
}

function claim(e: Press, run: () => unknown): true {
  e.preventDefault()
  run()
  return true
}

function stepOver(menu: NonNullable<Menu>, h: number, dir: number): number {
  const len = menuLen(menu)
  const items = menu.items as { disabled?: boolean }[]
  let n = h
  for (let k = 0; k < len; k++) {
    n = (n + dir + len) % len
    if (!items[n]?.disabled) return n
  }
  return h
}

function pickerKey(e: Press, k: ComposerKeys): boolean {
  const menu = k.menu
  if (!menu) return false
  if (e.key === 'Escape') {
    e.stopPropagation()
    return claim(e, k.closeMenu)
  }
  if (!menuLen(menu)) return false
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const dir = e.key === 'ArrowDown' ? 1 : -1
    return claim(e, () => k.setHi((h) => stepOver(menu, h, dir)))
  }
  if (e.key === 'Enter' && plain(e) && typedBareCommand(menu, k.hi)) {
    k.closeMenu()
    return false
  }
  return inserts(e) && claim(e, () => k.selectItem(k.hi, e.key === 'Tab'))
}

function inserts(e: Press): boolean {
  if (e.key === 'Tab') return plain(e)
  return e.key === 'Enter' && (plain(e) || (isCmdOrCtrl(e) && !e.shiftKey && !e.altKey))
}

function undoChord(e: Press, k: ComposerKeys): boolean {
  return isCmdOrCtrl(e) && !e.shiftKey && keyLetter(e) === 'z' && k.undoRestore() && claim(e, () => {})
}

function historyKey(e: Press, k: ComposerKeys): boolean {
  if (!plain(e) || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return false
  const up = e.key === 'ArrowUp'
  if (!up && k.history.atLive()) return false
  if (!k.rich.current?.caretOn(up ? 'first' : 'last')) return false
  if (!k.history.navHistory(up ? +1 : -1)) return false
  return claim(e, k.closeMenu)
}

function scrollThread(e: Press): boolean {
  if ((e.key !== 'PageUp' && e.key !== 'PageDown') || !plain(e)) return false
  return claim(e, () => {
    const t = document.querySelector<HTMLElement>('[data-region="thread"]')
    if (t) t.scrollTop += (e.key === 'PageUp' ? -0.9 : 0.9) * t.clientHeight
  })
}

function enterKey(e: Press, k: ComposerKeys): boolean {
  if (e.key !== 'Enter') return false
  if (isCmdOrCtrl(e)) return claim(e, k.steer)
  if (e.ctrlKey || e.metaKey) return claim(e, () => {})
  if (e.shiftKey || e.altKey) return claim(e, () => k.rich.current?.insertText('\n'))
  return claim(e, k.sendOrQueue)
}

const CHAIN = [undoChord, pickerKey, historyKey, scrollThread, enterKey]

export function composerKey(e: Press, k: ComposerKeys): void {
  for (const run of CHAIN) if (run(e, k)) return
}
