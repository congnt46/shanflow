// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import { useStore } from '../../store'
import type { AsidePage, AsideState } from '../../store/types'
import { CLOSED_ASIDES, findAside } from '../../store/aside-model'
import { trace } from '../lib/trace'
import { PlacementShell } from '../lib/placement/PlacementShell'
import type { PlacementMode } from '../lib/placement/mode'
import { useItemSwitcher } from '../lib/placement/ItemSwitcher'
import { PlusGlyph } from './asideGlyphs'
import { ASIDE_MODES, type AsidePlacement } from '../../store/slices/aside-placement'
import { useAsideHead } from './AsideHead'
import { AsideList } from './AsideList'
import { AsideConversation } from './AsideConversation'
import { AsideFoot } from './AsideFoot'

const log = trace('app')

function shownPage(st: AsideState): AsidePage {
  const gone = st.page.at === 'aside' && !findAside(st, st.page.id)
  if (st.page.at !== 'list' && !gone) return st.page
  return st.loaded && !st.list.length ? { at: 'new' } : { at: 'list', from: st.page.at === 'list' ? st.page.from : undefined }
}

function AsideEmpty() {
  return (
    <div className="aside-empty">
      <h2>No side chats yet</h2>
      <p>Ask about this session. It never sees what you ask here.</p>
    </div>
  )
}

function useAsidesLifecycle(sessionId: string): void {
  const loadAsides = useStore((s) => s.loadAsides)
  const prepareAside = useStore((s) => s.prepareAside)
  const releaseAside = useStore((s) => s.releaseAside)
  useEffect(() => {
    log('asides-open', { sessionId })
    loadAsides(sessionId)
    prepareAside(sessionId)
    return () => {
      log('asides-close', { sessionId })
      releaseAside(sessionId)
    }
  }, [sessionId])
}

const escInKeymap = (): boolean => true

export function AsidesPanel({ sessionId, placement }: { sessionId: string; placement: AsidePlacement }) {
  const st = useStore((s) => s.asides[sessionId]) ?? CLOSED_ASIDES
  const setAsidePlacement = useStore((s) => s.setAsidePlacement)
  const toggleAsides = useStore((s) => s.toggleAsides)
  useAsidesLifecycle(sessionId)

  const page = shownPage(st)
  const aside = page.at === 'aside' ? findAside(st, page.id) : undefined
  const empty = page.at === 'new' && st.loaded && !st.list.length
  const inAside = page.at !== 'list' && !empty
  const head = useAsideHead(inAside, aside)
  const openNewAside = useStore((s) => s.openNewAside)
  const sw = useItemSwitcher(head.title, inAside, {
    rows: '.a-row, .ax-new',
    current: '.a-row.cur',
    body: () => (
      <>
        <AsideList sessionId={sessionId} list={st.list} from={aside?.id} menu />
        <button type="button" className="ax-new" onClick={openNewAside}>
          <PlusGlyph />
          New side chat
        </button>
      </>
    )
  })
  const onPlacement = (p: PlacementMode): void => {
    if (!(ASIDE_MODES as PlacementMode[]).includes(p)) return
    log('aside-placement', { placement: p })
    setAsidePlacement(p as AsidePlacement)
  }

  return (
    <PlacementShell
      className="asides-panel"
      placement={placement}
      allowedModes={ASIDE_MODES}
      onPlacement={onPlacement}
      widthTool="asides"
      floatOpening="380px"
      draggable
      resizable
      label="Side chats"
      title={sw.title}
      meta={head.meta}
      actions={head.actions}
      backTitle="All side chats"
      {...(head.onBack ? { onBack: head.onBack } : {})}
      closeInDock
      onClose={toggleAsides}
      closeTitle="Close"
      overlayAbove={escInKeymap}
    >
      {page.at === 'list' && st.loaded && <AsideList sessionId={sessionId} list={st.list} from={page.from} />}
      {page.at === 'list' && !st.loaded && <div className="aside-list" />}
      {empty && <AsideEmpty />}
      {page.at !== 'list' && !empty && <AsideConversation sessionId={sessionId} aside={aside} />}
      {page.at !== 'list' && <AsideFoot sessionId={sessionId} aside={aside} quote={page.quote} />}
      {sw.menu}
    </PlacementShell>
  )
}
