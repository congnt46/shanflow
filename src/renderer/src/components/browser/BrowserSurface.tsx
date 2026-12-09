// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect } from 'react'
import type { BrowserPage } from '@shared/protocol'
import { browserShownId, useStore } from '../../store'
import { toolInWindow } from '../../store/tool-scope'
import { engineName } from './state/bound'
import { PlacementFrame } from '../lib/placement/PlacementFrame'
import type { InWindowPlacement, PlacementMode } from '../lib/placement/mode'
import { useItemSwitcher } from '../lib/placement/ItemSwitcher'
import { EqBars } from '../agents/bgGlyphs'
import { pageTitle } from './address'
import { ListToggle } from './ListToggle'
import { PageColumn } from './PageColumn'
import { PageList } from './PageList'
import { PageView } from './PageView'

const NO_PAGES: BrowserPage[] = []
const MODES: PlacementMode[] = ['popover', 'float', 'dock', 'full', 'window']
const BW_COL_W = 236

const fieldOwnsEscape = (): boolean => document.activeElement?.matches('.brw input') === true

export function BrowserSurface({ placement }: { placement: InWindowPlacement }): React.JSX.Element {
  const sessionId = useStore((s) => s.activeId)
  const full = placement === 'full'
  const pop = useStore((s) => s.browserPop)
  const listOnly = placement === 'dock' && pop
  const { pages, page: shown } = useShownPage(sessionId, full)
  const page = listOnly ? null : shown
  const close = useStore((s) => s.closeBrowser)
  const column = useColumn(sessionId, pages, page, full)
  const onPlacement = usePlaceBrowser()
  const holder = useStore((s) => (sessionId && pages.some((p) => p.control === 'agent') ? engineName(s, sessionId) : null))
  const narrow = placement === 'dock' || placement === 'float'
  const { back, toList } = useBack(sessionId, pages, narrow ? page : null)
  const sw = usePageSwitcher({ sessionId, pages, page, placement, listBeside: 'aside' in column })
  const away = useStore((s) => toolInWindow(s, 'browser'))
  const dismiss = useStore((s) => s.dismissTool)
  useEffect(() => {
    if (away) dismiss('browser')
  }, [away, dismiss])
  if (away) return <></>
  return (
    <PlacementFrame
      className={page ? 'brw brw-hole' : 'brw'}
      placement={placement}
      allowedModes={MODES}
      onPlacement={onPlacement}
      label="Browser"
      title={<HeadTitle page={page} full={full} column={'aside' in column} name={sw.title} />}
      {...column}
      widthTool="browser"
      draggable
      resizable
      closeInDock
      onClose={placement === 'popover' ? toList : close}
      ownsEscape={fieldOwnsEscape}
      closeTitle={placement === 'popover' ? 'Back to pages' : 'Close Browser'}
      {...(holder ? { waiting: { window: `${holder} is using this page. Take over first.` } } : {})}
      {...back}
    >
      {sessionId ? (
        <BrowserBody
          sessionId={sessionId}
          pages={pages}
          page={page}
          list={narrow && !page}
          selected={listOnly ? (shown?.id ?? null) : null}
        />
      ) : (
        <div className="pfacet-body">
          <div className="ov-empty">No active session.</div>
        </div>
      )}
      {sw.menu}
    </PlacementFrame>
  )
}

function useBack(
  sessionId: string | null,
  pages: BrowserPage[],
  page: BrowserPage | null
): { back: { backLabel?: React.ReactNode; backTitle?: string; onBack?: () => void }; toList: () => void } {
  const showPage = useStore((s) => s.showBrowserPage)
  const toList = (): void => {
    if (sessionId) showPage(sessionId, null)
  }
  if (!page) return { back: {}, toList }
  const heldAway = pages.some((p) => p.control === 'agent' && p.id !== page.id)
  return { back: { backLabel: <><span className="bk-txt">pages</span>{heldAway && <EqBars />}</>, backTitle: 'Back to pages', onBack: toList }, toList }
}

function usePageSwitcher(p: {
  sessionId: string | null
  pages: BrowserPage[]
  page: BrowserPage | null
  placement: InWindowPlacement
  listBeside: boolean
}) {
  const { sessionId, pages, page, placement } = p
  const wide = placement === 'full'
  const on = placement === 'dock' || placement === 'float' || (wide && !p.listBeside)
  return useItemSwitcher(<span className="bw-title">{page ? pageTitle(page) : ''}</span>, on && !!sessionId && !!page, {
    rows: '.pl-row, .pl-new',
    current: '.pl-row.on',
    body: () => <PageList sessionId={sessionId!} pages={pages} selected={page?.id ?? null} />,
    wideWidth: wide ? BW_COL_W : undefined
  })
}

function usePlaceBrowser(): (m: PlacementMode) => void {
  const place = useStore((s) => s.placeBrowser)
  const toWindow = useStore((s) => s.placeToolWindow)
  return useCallback((m: PlacementMode) => (m === 'window' ? void toWindow('browser') : m !== 'bottom' && place(m)), [place, toWindow])
}

function useColumn(sessionId: string | null, pages: BrowserPage[], page: BrowserPage | null, full: boolean): { aside?: React.JSX.Element } {
  const off = useStore((s) => s.browserListOff)
  if (!full || off || !sessionId) return {}
  return { aside: <PageColumn sessionId={sessionId} pages={pages} selected={page?.id ?? null} /> }
}

function HeadTitle({
  page,
  full,
  column,
  name
}: {
  page: BrowserPage | null
  full: boolean
  column: boolean
  name: React.ReactNode
}): React.JSX.Element {
  return (
    <>
      {full && !column && <ListToggle />}
      {page ? name : <span className="bw-title">{column ? 'New page' : 'Browser'}</span>}
    </>
  )
}

function useShownPage(sessionId: string | null, full: boolean): { pages: BrowserPage[]; page: BrowserPage | null } {
  const pages = useStore((s) => (sessionId ? s.browserPages[sessionId] : undefined)) ?? NO_PAGES
  const id = useStore((s) => (sessionId ? browserShownId(s, sessionId, full) : null))
  return { pages, page: pages.find((p) => p.id === id) ?? null }
}

function BrowserBody({
  sessionId,
  pages,
  page,
  list,
  selected
}: {
  sessionId: string
  pages: BrowserPage[]
  page: BrowserPage | null
  list: boolean
  selected: string | null
}): React.JSX.Element {
  return (
    <div className="bw-body">
      {list ? <PageList sessionId={sessionId} pages={pages} selected={selected} /> : <PageView page={page} sessionId={sessionId} />}
    </div>
  )
}
