// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { bySession } from '../../components/browser/state/pages'
import type { InAppPlacement } from '@shared/protocol'
import type { State } from '../types'
import { browserOnScreen, browserShownId, panelOpen, sideFree } from '../dock-visibility'
import type { EventHandlers, EventOf, Slice } from './kit'

const api = window.api

export interface BrowserSlice {
  browserFull: boolean
  browserFloat: boolean
  browserPop: boolean
  browserFlash: number

  hydrateBrowser(): Promise<void>
  toggleBrowser(): void
  closeBrowser(): void
  focusBrowserAddress(): void
  setBrowserFull(full: boolean): void
  placeBrowser(at: BrowserPlacement): void
  openBrowserAtFront(): void
  openLinkInBrowser(sessionId: string, url: string): Promise<boolean>
  snapshotBrowserPage(pageId: string): Promise<void>
}

export type BrowserPlacement = InAppPlacement | 'popover'

function revealBrowser(s: State): void {
  if (s.placements.browser === 'float') s.placeBrowser('float')
  else s.revealFacet('browser')
}

export const createBrowserSlice: Slice<BrowserSlice> = (set, get) => ({
  browserFull: false,
  browserFloat: false,
  browserPop: false,
  browserFlash: 0,

  hydrateBrowser: async () => {
    const listed = bySession(await api.browserList())
    set((s) => ({ browserPages: { ...listed, ...s.browserPages } }))
  },
  toggleBrowser: () => {
    const s = get()
    if (s.browserFull || s.browserFloat) s.closeBrowser()
    else if (s.placements.browser === 'float' && !browserOnScreen(s)) s.placeBrowser('float')
    else if (s.placements.browser === 'full' && !browserOnScreen(s)) {
      s.setPanelFacet('browser')
      s.setBrowserFull(true)
    } else s.showFacet('browser')
  },
  closeBrowser: () => {
    const s = get()
    if (s.browserFull || s.browserFloat) set({ browserFull: false, browserFloat: false })
    else if (browserOnScreen(s)) s.toggleDockCollapsed()
  },
  focusBrowserAddress: () => {
    const s = get()
    const sessionId = s.activeId
    if (!sessionId) return
    if (inWindow(s, sessionId)) return void api.browserFocusWindow(sessionId, 'address').catch(() => {})
    if (!browserOnScreen(s)) revealBrowser(s)
    s.selectAddress(sessionId)
  },
  setBrowserFull: (full) => get().placeBrowser(full ? 'full' : 'dock'),
  placeBrowser: (at) => {
    const s = get()
    const sessionId = s.activeId
    const page = sessionId ? browserShownId(s, sessionId, s.browserFull) : null
    s.rememberPlacement('browser', at === 'popover' ? 'dock' : at)
    if (at === 'dock' || at === 'popover') {
      set({ browserFull: false, browserFloat: false, browserPop: at === 'popover' })
      if (at === 'popover' && sessionId) s.showBrowserPage(sessionId, page)
      return s.revealFacet('browser')
    }
    if (s.panelFacet === 'browser' && panelOpen(s)) s.toggleDockCollapsed()
    s.showSide()
    set({ browserFull: at === 'full', browserFloat: at === 'float', browserPop: false })
  },
  openBrowserAtFront: () => {
    const s = get()
    const sessionId = s.activeId
    if (!sessionId) return
    const front = s.browserFront[sessionId]
    if (inWindow(s, sessionId)) return void (front && api.browserFocusWindow(sessionId, { pageId: front }).catch(() => {}))
    if (front) s.showBrowserPage(sessionId, front)
    if (!browserOnScreen(s)) revealBrowser(s)
    set((st) => ({ browserFlash: st.browserFlash + 1 }))
  },
  openLinkInBrowser: async (sessionId, url) => {
    const opened = await api.browserOpenPage(sessionId, url).catch(() => null)
    if (!opened || !('pageId' in opened)) return false
    const s = get()
    if (inWindow(s, sessionId)) {
      api.browserFocusWindow(sessionId, { pageId: opened.pageId }).catch(() => {})
      return true
    }
    s.showBrowserPage(sessionId, opened.pageId)
    if (!browserOnScreen(s)) revealBrowser(s)
    set((st) => ({ browserFlash: st.browserFlash + 1 }))
    return true
  },
  snapshotBrowserPage: async (pageId) => {
    const image = await api.browserSnapshot(pageId).catch(() => null)
    if (image) set({ pendingBrowserImage: { name: `browser-${pageId}.jpg`, image } })
  }
})

export const browserEvents: EventHandlers<'browser.reveal'> = {
  'browser.reveal': (_set, get, e) => revealPage(get(), e)
}

function revealPage(s: State, e: EventOf<'browser.reveal'>): void {
  if (s.activeId !== e.sessionId || inWindow(s, e.sessionId)) return
  if (e.user) {
    if (browserOnScreen(s)) s.showBrowserPage(e.sessionId, e.pageId)
    return
  }
  if (!sideFree(s)) return
  if (!s.browserPop) s.showBrowserPage(e.sessionId, e.pageId)
  revealBrowser(s)
}

export function inWindow(s: Pick<State, 'toolWindows'>, sessionId: string): boolean {
  return s.toolWindows.some((w) => w.tool === 'browser' && w.scope.sessionId === sessionId)
}
