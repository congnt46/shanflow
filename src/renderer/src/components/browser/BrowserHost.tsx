// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createElement, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BROWSER_PAGE_TAG, type BrowserPage } from '@shared/protocol'
import { useStore } from './state/bound'
import { docZoom, layoutRect } from '../../fontScale'
import { guardAppFocus, keepUsersPage } from './appFocusGuard'
import { browserSlot, subscribeBrowserSlot } from './browserSlot'
import { groundRect, placePages, type PagePlace, type Rect, type Size } from './hostLayout'

interface WebviewElement extends HTMLElement {
  getWebContentsId(): number
}

const PRESS_TAKES_MS = 3000

export function BrowserHost({ away }: { away?: string | undefined }): React.JSX.Element {
  const bySession = useStore((s) => s.browserPages)
  const pages = useMemo(() => Object.entries(bySession).flatMap(([sid, ps]) => (sid === away ? [] : ps)), [bySession, away])
  const hostRef = useRef<HTMLDivElement>(null)
  useHostPlacement(hostRef, pages)
  useAgentFocusGuard()
  return (
    <div className="brw-host" ref={hostRef}>
      <div className="brw-ground" hidden />
      {}
      {pages.map((p) => (
        <PageWebview key={`${p.id}:${p.jar}`} pageId={p.id} />
      ))}
    </div>
  )
}

const PageWebview = memo(function PageWebview({ pageId }: { pageId: string }): React.JSX.Element {
  const [src] = useState(() => firstSrc(pageId))
  const ref = useCallback(
    (el: WebviewElement | null) => {
      if (!el) return undefined
      let reported = -1
      const report = (): void => {
        let id: number
        try {
          id = el.getWebContentsId()
        } catch {
          return
        }
        if (id === reported) return
        reported = id
        window.api.browserGuestAttached(pageId, id).catch(() => {})
      }
      el.addEventListener('did-attach', report)
      el.addEventListener('dom-ready', report)
      return () => {
        el.removeEventListener('did-attach', report)
        el.removeEventListener('dom-ready', report)
      }
    },
    [pageId]
  )
  const props: Record<string, unknown> = { ref, 'data-page': pageId, partition: BROWSER_PAGE_TAG + pageId, src, allowpopups: 'true' }
  return createElement('webview', props)
})

function firstSrc(pageId: string): string {
  const pages = Object.values(useStore.getState().browserPages).flat()
  return pages.find((p) => p.id === pageId)?.url || 'about:blank'
}

function useAgentFocusGuard(): void {
  useEffect(() => {
    const pressedAt = new Map<string, number>()
    const watches = new Map<string, () => void>()
    const agentPressed = (pageId: string): boolean => {
      const held = Object.values(useStore.getState().browserPages).some((ps) => ps.some((p) => p.id === pageId && p.control === 'agent'))
      return held && Date.now() - (pressedAt.get(pageId) ?? 0) < PRESS_TAKES_MS
    }
    const off = useStore.subscribe((s, prev) => {
      if (s.browserCursor === prev.browserCursor) return
      for (const [pageId, c] of Object.entries(s.browserCursor)) {
        if (!c.press || c === prev.browserCursor[pageId]) continue
        pressedAt.set(pageId, Date.now())
        watches.get(pageId)?.()
        watches.set(pageId, keepUsersPage(pageId, agentPressed, PRESS_TAKES_MS))
      }
    })
    const unguard = guardAppFocus(agentPressed)
    return () => {
      off()
      unguard()
      for (const stop of watches.values()) stop()
    }
  }, [])
}

function useHostPlacement(host: React.RefObject<HTMLDivElement | null>, pages: readonly BrowserPage[]): void {
  const last = useRef(new Map<string, Rect>())
  const reported = useRef<string | null | undefined>(undefined)
  const key = pages.map((p) => `${p.id}:${p.jar}=${p.viewport ? `${p.viewport.width}x${p.viewport.height ?? ''}@${p.zoom}` : ''}`).join(' ')
  useEffect(() => {
    let frame = 0
    const tick = (): void => {
      frame = 0
      const slot = visibleSlot()
      writePlaces(host.current, placePages(pages, slot, last.current, windowSize()), last.current)
      writeLayer(host.current)
      const now = slot?.pageId ?? null
      if (now !== reported.current) window.api.browserShown(now).catch(() => {})
      reported.current = now
      if (browserSlot()) frame = requestAnimationFrame(tick)
    }
    const kick = (): void => {
      cancelAnimationFrame(frame)
      tick()
    }
    tick()
    const off = subscribeBrowserSlot(kick)
    window.addEventListener('resize', kick)
    return () => {
      cancelAnimationFrame(frame)
      off()
      window.removeEventListener('resize', kick)
    }
  }, [host, key])
}

function visibleSlot(): { pageId: string; rect: Rect } | null {
  const slot = browserSlot()
  if (!slot) return null
  const visible = typeof slot.el.checkVisibility !== 'function' || slot.el.checkVisibility({ visibilityProperty: true })
  const rect = layoutRect(slot.el)
  if (!visible || rect.width <= 0 || rect.height <= 0) return null
  return { pageId: slot.pageId, rect }
}

function windowSize(): Size {
  const z = docZoom()
  return { width: window.innerWidth / z, height: window.innerHeight / z }
}

function writePlaces(host: HTMLElement | null, places: Map<string, PagePlace>, last: Map<string, Rect>): void {
  if (!host) return
  for (const el of host.querySelectorAll<HTMLElement>('webview[data-page]')) {
    const id = el.dataset['page'] ?? ''
    const place = places.get(id)
    if (!place) continue
    last.set(id, place.slot)
    writeCss(el, boxCss(place))
    const shown = place.shown ? '1' : '0'
    if (el.dataset['shown'] === shown) continue
    el.dataset['shown'] = shown
    el.tabIndex = place.shown ? 0 : -1
    el.setAttribute('aria-hidden', String(!place.shown))
    if (place.shown) el.dataset['region'] = 'panel'
    else delete el.dataset['region']
  }
  const ground = host.querySelector<HTMLElement>('.brw-ground')
  if (ground) writeGround(ground, groundRect(places))
}

function writeLayer(host: HTMLElement | null): void {
  const over = browserSlot()?.el.closest('.ladder-float, .ladder-popover')
  const layer = over ? (over.classList.contains('ladder-float') ? 'float' : 'popover') : 'dock'
  if (host && host.dataset['layer'] !== layer) host.dataset['layer'] = layer
}

function writeGround(ground: HTMLElement, rect: Rect | null): void {
  if (ground.hidden !== (rect === null)) ground.hidden = rect === null
  if (rect) writeCss(ground, rectCss(rect))
}

function writeCss(el: HTMLElement, css: string): void {
  if (el.dataset['box'] === css) return
  el.dataset['box'] = css
  el.style.cssText = css
}

const rectCss = ({ x, y, width, height }: Rect): string => `left:${x}px;top:${y}px;width:${width}px;height:${height}px`

const boxCss = ({ box, scale }: PagePlace): string =>
  scale < 1 ? `${rectCss(box)};transform:scale(${scale});transform-origin:0 0` : rectCss(box)
