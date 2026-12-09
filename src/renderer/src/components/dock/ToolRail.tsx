// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useMemo, type ReactElement } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useStore, railAway } from '../../store'
import type { PanelFacet } from '../../store/types'
import { RailFoot } from './RailFoot'
import { RailMore } from './RailMore'
import { useRailReveal } from './useRailReveal'
import { RailGuide, useRailGuide } from './RailGuide'
import { useRailToolbar, type RailToolbar } from './useRailToolbar'
import { useShellsRunning } from './terminal/termLive'
import { inFolder, runWorktreeOf } from '../smartrun/runFolder'
import { FilesGlyph, ChangesGlyph, TerminalToolGlyph, GlobeGlyph, DetailsGlyph } from '../icons'
import {
  activateRail,
  railAria,
  railName,
  useRailFlash,
  runFailed,
  RAIL_LABEL,
  RAIL_ORDER,
  type RailTool
} from '../../rail'
import { trace } from '../lib/trace'
import { chordLabel } from '../lib/chords'
import { ACCEL_HOLD_MS, accelHoldKey, useStillHold } from '../../shortcuts/hold'
import { WINDOW_GLYPH } from '../lib/placement/icons'
import { toolInWindow } from '../../store/tool-scope'

const log = trace('dock')

interface RailFlagState {
  panelFacet: PanelFacet
  dockCollapsed: boolean
  reviewDocked: boolean
  view: string
  browserFull: boolean
  detailsAway: boolean
  changesOut: boolean
  filesOut: boolean
  termOut: boolean
}

function railBtnFlags(id: PanelFacet, s: RailFlagState): { active: boolean; selected: boolean } {
  const facetShown = s.panelFacet === id && !s.dockCollapsed && !s.reviewDocked
  const own =
    (id === 'files' && (s.view === 'files' || s.filesOut)) ||
    (id === 'browser' && s.browserFull) ||
    (id === 'details' && s.detailsAway) ||
    (id === 'changes' && s.changesOut) ||
    (id === 'terminal' && s.termOut)
  return {
    active: facetShown || own,
    selected: s.panelFacet === id || own
  }
}

interface RailItem {
  id: RailTool
  glyph: ReactElement
  badge?: number
  inbox?: boolean
  attn?: boolean
  flash?: boolean
}

interface TileProps {
  item: RailItem
  active: boolean
  held: boolean
  folded: boolean
  toolbar: RailToolbar
}

function RailTile({ item: { id, glyph, badge, inbox, attn, flash }, active, held, folded, toolbar }: TileProps) {
  const key = chordLabel(`rail.${id}`)
  const counted = badge != null && badge > 0
  const away = held ? ' · In a window' : ''
  return (
    <button
      className={`prail-btn${active || held ? ' active' : ''}${held ? ' in-window' : ''}${flash ? ' prail-flash' : ''}`}
      aria-pressed={active || held}
      aria-label={railName(id, badge, attn) + away}
      data-tip={(folded ? railName(id, badge, attn) : RAIL_LABEL[id]) + away}
      {...(key ? { 'data-key': key } : {})}
      aria-keyshortcuts={railAria(id)}
      {...toolbar.tile(id)}
      onClick={() => {
        const s = useStore.getState()
        log('facet.switch', { to: id, from: s.panelFacet, collapsed: s.dockCollapsed })
        activateRail(s, id)
      }}
    >
      {}
      <span className="prail-g">
        {glyph}
        {(counted || attn) && (
          <span className={`prail-badge${inbox ? ' inbox' : ''}${attn ? ' attn' : ''}${counted ? '' : ' dot'}`}>
            {counted ? (badge > 99 ? '99+' : badge) : ''}
          </span>
        )}
      </span>
      <span className="prail-lbl">{RAIL_LABEL[id]}</span>
      {attn && <i className="prail-edge-dot" aria-hidden="true" />}
      {held && (
        <span className="rwin" aria-hidden="true">
          {WINDOW_GLYPH}
        </span>
      )}
    </button>
  )
}

function useRailItems(): Record<RailTool, RailItem> {
  const activeId = useStore((s) => s.activeId)
  const changesCount = useStore((s) => (activeId ? s.changes[activeId]?.files.length ?? 0 : 0))
  const projectId = useStore(
    (s) => (activeId ? s.sessions.find((x) => x.id === activeId)?.projectId : undefined) ?? null
  )
  const projectRuns = useStore((s) => (projectId ? s.smartRuns[projectId] : undefined))
  const folder = useStore((s) => runWorktreeOf(s, activeId)?.path)
  const runsLive = useMemo(
    () => inFolder(projectRuns ?? [], folder).filter((r) => r.status === 'running').length,
    [projectRuns, folder]
  )
  const termRunning = useShellsRunning(projectId ?? undefined) + runsLive
  const termFailed = useStore(runFailed)
  const browserFlash = useRailFlash(useStore((s) => s.browserFlash))
  return {
    details: { id: 'details', glyph: <DetailsGlyph /> },
    browser: { id: 'browser', glyph: <GlobeGlyph />, flash: browserFlash },
    files: { id: 'files', glyph: <FilesGlyph /> },
    changes: { id: 'changes', glyph: <ChangesGlyph />, badge: changesCount },
    terminal: { id: 'terminal', glyph: <TerminalToolGlyph />, badge: termRunning, attn: termFailed }
  }
}

const PEEK = { ms: ACCEL_HOLD_MS, still: true }

export function ToolRail({ reviewDocked, changesOut, filesOut }: { reviewDocked: boolean; changesOut: boolean; filesOut: boolean }) {
  const panelFacet = useStore((s) => s.panelFacet)
  const view = useStore((s) => s.view)
  const dockCollapsed = useStore((s) => s.dockCollapsed)
  const browserFull = useStore((s) => s.browserFull || s.browserFloat)
  const detailsAway = useStore((s) => s.detailsAt != null)
  const termOut = useStore((s) => s.termAt != null || s.termBottom)
  const folded = useStore((s) => s.railFolded)
  const peek = useStillHold(view === 'session' ? accelHoldKey() : null, PEEK)
  const guide = useRailGuide()
  const reveal = useRailReveal(useStore(railAway), peek, guide.up)
  const items = useRailItems()
  const inWindow = useStore(useShallow((s) => RAIL_ORDER.filter((t) => t !== 'details' && toolInWindow(s, t))))
  const flags = { panelFacet, dockCollapsed, reviewDocked, view, browserFull, detailsAway, changesOut, filesOut, termOut }
  const toolbar = useRailToolbar(RAIL_ORDER, RAIL_ORDER.find((id) => railBtnFlags(id, flags).selected) ?? null)
  const tile = (id: RailTool): ReactElement => (
    <RailTile
      key={id}
      item={items[id]}
      active={railBtnFlags(id, flags).active}
      held={inWindow.includes(id)}
      folded={folded}
      toolbar={toolbar}
    />
  )

  return (
    <nav
      ref={reveal.railRef}
      className={`prail${reveal.out ? ' out' : ''}${peek ? ' peek' : ''}${guide.up ? ' guided' : ''}`}
      aria-label="Tool panels"
      {...reveal.rail}
    >
      <div
        className="prail-tabs"
        role="toolbar"
        aria-orientation="vertical"
        aria-label="Side panel"
        onKeyDown={toolbar.onKeyDown}
      >
        <div className="prail-scope" role="group" aria-label="Session tools">
          {tile('details')}
          {tile('browser')}
        </div>
        <div className="prail-scope" role="group" aria-label="Project tools">
          {tile('files')}
          {tile('changes')}
          {tile('terminal')}
        </div>
      </div>
      <RailMore railRef={reveal.railRef} onClosed={reveal.release} />
      <RailFoot railRef={reveal.railRef} onClosed={reveal.release} />
      {guide.up && <RailGuide railRef={reveal.railRef} onClose={guide.close} />}
    </nav>
  )
}
