// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { docZoom } from '../../../fontScale'
import { keyTip } from '../chords'

export interface SwitcherList {
  rows: string
  current: string
  body: () => ReactNode
  wideWidth?: number | undefined
  afterPick?: () => boolean
}

const OPEN = 'switcher-open'

function Chevron(): React.JSX.Element {
  return (
    <svg className="ts-cv" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 6.25 8 9.75l3.5-3.5" />
    </svg>
  )
}

export function openPanelSwitcher(dir: 1 | -1): boolean {
  const btn = document.activeElement?.closest('[data-region="panel"]')?.querySelector<HTMLElement>('.ts-sw')
  if (!btn) return false
  btn.dispatchEvent(new CustomEvent(OPEN, { detail: dir }))
  return true
}

export function useItemSwitcher(name: ReactNode, on: boolean, list: SwitcherList): { title: ReactNode; menu: ReactNode } {
  const [open, setOpen] = useState<0 | 1 | -1 | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = btn.current
    if (!on || !el) return undefined
    const onOpen = (e: Event): void => {
      const dir = (e as CustomEvent<1 | -1>).detail
      if (menu.current) stepRows(menu.current, list.rows, dir)
      else setOpen(dir)
    }
    el.addEventListener(OPEN, onOpen)
    return () => el.removeEventListener(OPEN, onOpen)
  }, [on, list.rows])

  if (!on) return { title: <span className="ts-name">{name}</span>, menu: null }
  const close = (refocus: boolean): void => {
    setOpen(null)
    if (refocus) btn.current?.focus()
  }
  const picked = (): void => {
    const panel = btn.current?.closest('[data-region="panel"]')
    close(false)
    requestAnimationFrame(() => {
      if (!list.afterPick?.()) (panel?.isConnected ? panel : document).querySelector<HTMLElement>('.ts-sw')?.focus()
    })
  }
  return {
    title: (
      <button
        ref={btn}
        className={`ts-sw${open != null ? ' open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open != null}
        data-tip="Switch"
        {...keyTip('recent')}
        onClick={() => setOpen(open == null ? 0 : null)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown') return
          e.preventDefault()
          setOpen(0)
        }}
      >
        {name}
        <Chevron />
      </button>
    ),
    menu: open != null && <SwitchMenu menuRef={menu} anchor={btn} list={list} start={open} onClose={close} onPick={picked} />
  }
}

function stepRows(menu: HTMLElement, sel: string, dir: number, to?: 'home' | 'end'): void {
  const rows = [...menu.querySelectorAll<HTMLElement>(sel)]
  const i = rows.indexOf(document.activeElement as HTMLElement)
  const at = to === 'home' ? 0 : to === 'end' ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, i + dir))
  rows[at]?.focus()
}

function SwitchMenu({
  menuRef,
  anchor,
  list,
  start,
  onClose,
  onPick
}: {
  menuRef: RefObject<HTMLDivElement | null>
  anchor: RefObject<HTMLButtonElement | null>
  list: SwitcherList
  start: 0 | 1 | -1
  onClose: (refocus: boolean) => void
  onPick: () => void
}): React.JSX.Element {
  const [left, setLeft] = useState<number | null>(null)
  const [top, setTop] = useState<number | null>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const wide = list.wideWidth != null

  useLayoutEffect(() => {
    const menu = menuRef.current!
    const body = menu.offsetParent
    const z = docZoom()
    if (wide && anchor.current && body) setLeft((anchor.current.getBoundingClientRect().left - body.getBoundingClientRect().left) / z)
    const heads = [...(menu.closest('[data-region="panel"]')?.querySelectorAll('.ladder-head, .item-head') ?? [])]
    if (body && heads.length) setTop((Math.max(...heads.map((h) => h.getBoundingClientRect().bottom)) - body.getBoundingClientRect().top) / z + 2)
    const rows = [...menu.querySelectorAll<HTMLElement>(list.rows)]
    const cur = Math.max(0, rows.findIndex((r) => r.matches(list.current)))
    rows[(cur + start + rows.length) % rows.length]?.focus()
  }, [])

  useEffect(() => {
    const down = (e: PointerEvent): void => {
      const t = e.target as Node
      if (!menuRef.current?.contains(t) && !anchor.current?.contains(t)) closeRef.current(false)
    }
    document.addEventListener('pointerdown', down, true)
    return () => document.removeEventListener('pointerdown', down, true)
  }, [menuRef, anchor])

  return (
    <div
      ref={menuRef}
      className={`ts-menu${wide ? ' wide' : ''}`}
      role="menu"
      aria-label="Switch"
      style={{
        ...(wide && left != null ? { left, width: list.wideWidth } : {}),
        ...(top != null ? { top, maxHeight: `calc(100% - ${top + 8}px)` } : {})
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          return onClose(true)
        }
        const tab = e.key === 'Tab' && e.ctrlKey
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || tab) {
          e.preventDefault()
          const back = e.key === 'ArrowUp' || (tab && e.shiftKey)
          return stepRows(menuRef.current!, list.rows, back ? -1 : 1, e.key === 'Home' ? 'home' : e.key === 'End' ? 'end' : undefined)
        }
        const target = e.target as HTMLElement
        if ((e.key === 'Enter' || e.key === ' ') && target.matches(list.rows) && target.tagName !== 'BUTTON') {
          e.preventDefault()
          onPick()
        }
      }}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest(list.rows)) onPick()
      }}
    >
      {list.body()}
    </div>
  )
}
