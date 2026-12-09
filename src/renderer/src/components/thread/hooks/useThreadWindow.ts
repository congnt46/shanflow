// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { prefersReducedMotion } from '../../lib/reducedMotion'
import { trace } from '../../lib/trace'
import type { Follow } from './useFollow'
import { WINDOW, type ThreadBlocks } from './useThreadBlocks'

const log = trace('window')

const FLASH_MS = 1600

export interface RevealHow {
  smooth?: boolean
  flash?: boolean
}

const itemSelector = (id: string): string => `[data-turn-id="${CSS.escape(id)}"], [data-item-ids~="${CSS.escape(id)}"]`

export function useThreadWindow(scrollRef: RefObject<HTMLDivElement | null>, follow: Follow, view: ThreadBlocks) {
  const { limit, setLimit } = view
  const anchor = useRef<{ height: number; top: number } | null>(null)
  const seeking = useRef<({ id: string } & RevealHow) | null>(null)
  const whole = useRef(false)

  const grow = (reason: string, to: number): void => {
    follow.release(reason)
    const el = scrollRef.current!
    anchor.current = { height: el.scrollHeight, top: el.scrollTop }
    log(reason, { from: limit, to })
    setLimit(to)
  }

  const seek = (): void => {
    const want = seeking.current
    if (!want) return
    seeking.current = null
    const el = scrollRef.current!.querySelector<HTMLElement>(itemSelector(want.id))
    if (!el) return
    log('reveal', { id: want.id })
    follow.revealElement(el, { block: 'start', behavior: want.smooth && !prefersReducedMotion() ? 'smooth' : 'auto' })
    if (!want.flash) return
    el.classList.add('open-at-flash')
    setTimeout(() => el.classList.remove('open-at-flash'), FLASH_MS)
  }

  useLayoutEffect(() => {
    const el = scrollRef.current!
    if (anchor.current) {
      el.scrollTop = el.scrollHeight - anchor.current.height + anchor.current.top
      log('anchor-restore', { limit, top: el.scrollTop })
      anchor.current = null
    }
    seek()
  }, [limit])

  const loadEarlier = (): void => grow('load-earlier', limit + WINDOW)

  const revealItem = (id: string, how: RevealHow = {}): void => {
    seeking.current = { id, ...how }
    const need = view.blocksFrom(id)
    if (need > limit) return grow('reveal-grow', Math.ceil(need / WINDOW) * WINDOW)
    seek()
  }

  const scrolledTo = (top: number, up: boolean): void => {
    if (up && top < 600 && view.start > 0 && !anchor.current) grow('prefetch', limit + WINDOW)
    else if (!up && limit > WINDOW && follow.following() && !whole.current) setLimit(WINDOW)
  }

  const showWhole = (on: boolean): void => {
    whole.current = on
    if (on && view.start > 0) grow('show-whole', Infinity)
  }

  return { loadEarlier, revealItem, scrolledTo, showWhole }
}
