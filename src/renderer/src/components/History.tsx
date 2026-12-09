// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { shownStatuses } from '../store/session-status'
import type { SearchHit } from '@shared/protocol'
import { sessionEngine } from '@shared/codex'
import { HitCard, sessionFact, visiblePassages, type NavRow } from './history/HitCard'
import { EngineMark, useEngineMarks } from './engines/EngineMark'
import { ScopeMenu } from './history/ScopeMenu'
import { ArrangeMenu } from './history/ArrangeMenu'
import { dotClass } from './lib/presence'
import { Search } from './icons'
import { trace } from './lib/trace'
import { isComposing } from './lib/keyboard'
import { useMeasuredRowHeight, useRowWindow } from './lib/useRowWindow'
import { FactDot } from './lib/FactDot'
import { useListCursor } from './lib/useListCursor'
import { revealOpened } from './sidebar/revealSession'

const PROBE = {
  position: 'absolute',
  visibility: 'hidden',
  pointerEvents: 'none'
} as const

const nav = trace('nav')

const isListKey = (e: React.KeyboardEvent): boolean =>
  (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') && !e.defaultPrevented && !isComposing(e)

export function History() {
  const projects = useStore((s) => s.projects)
  const activeWorkspaceId = useStore((s) => s.activeWorkspaceId)
  const allSessions = useStore((s) => s.sessions)
  const archivedSessions = useStore((s) => s.archivedSessions)
  const statuses = useStore(shownStatuses)
  const query = useStore((s) => s.searchQuery)
  const setQuery = useStore((s) => s.setSearchQuery)
  const picks = useStore((s) => s.searchProjectIds)
  const setScope = useStore((s) => s.setSearchScope)
  const arrange = useStore((s) => s.searchArrange)
  const setArrange = useStore((s) => s.setSearchArrange)
  const openSearchHit = useStore((s) => s.openSearchHit)
  const openAtPassage = useStore((s) => s.openAtPassage)
  const marked = useEngineMarks()

  const q = query.trim()

  const wsProjects = useMemo(
    () => projects.filter((p) => p.workspaceId === activeWorkspaceId),
    [projects, activeWorkspaceId]
  )
  const wsIds = useMemo((): string[] => wsProjects.map((p) => p.id), [wsProjects])
  const ticks = useMemo(() => picks.filter((id) => wsIds.includes(id)), [picks, wsIds])
  const scoped = ticks.length > 0
  const projectNameMap = useMemo(
    () => new Map<string, string>(wsProjects.map((p) => [p.id, p.name])),
    [wsProjects]
  )
  const pool = useMemo(() => {
    const ids = new Set(wsProjects.map((p) => p.id))
    return [...allSessions, ...archivedSessions]
      .filter((s) => ids.has(s.projectId))
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
  }, [allSessions, archivedSessions, wsProjects])
  const poolProjectCount = new Set(pool.map((s) => s.projectId)).size

  useEffect(() => void window.api.warmSearch({ projectIds: wsIds }).catch(() => undefined), [wsIds])

  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [elsewhere, setElsewhere] = useState(false)
  const seq = useRef(0)
  useEffect(() => {
    if (!q) {
      setHits(null)
      setElsewhere(false)
      return
    }
    const mine = ++seq.current
    const picked = ticks.length ? { projectIds: ticks } : undefined
    const scope = picked ?? { projectIds: wsIds }
    const t = setTimeout(() => {
      window.api
        .searchSessions(q, scope)
        .then(async (res) => {
          if (seq.current !== mine) return
          setHits(res)
          if (!res.length && picked) {
            const wide = await window.api.searchSessions(q, { projectIds: wsIds }).catch(() => [])
            if (seq.current === mine) setElsewhere(wide.length > 0)
          } else setElsewhere(false)
        })
        .catch(() => {
          if (seq.current === mine) setHits([])
        })
    }, 250)
    return () => clearTimeout(t)
  }, [q, ticks, wsIds])

  const byId = useMemo(() => new Map(pool.map((s) => [s.id, s])), [pool])
  const joined = (hits ?? []).flatMap((h) => {
    const session = byId.get(h.sessionId)
    return session ? [{ hit: h, session }] : []
  })
  const sorted = [...joined].sort((a, b) =>
    arrange.sort === 'alphabet'
      ? a.session.title.localeCompare(b.session.title)
      : b.session.lastActiveAt - a.session.lastActiveAt
  )
  const groups: { label: string | null; rows: typeof sorted }[] = []
  if (arrange.group === 'project') {
    const byLabel = new Map<string, typeof sorted>()
    for (const r of sorted) {
      const label = projectNameMap.get(r.session.projectId) ?? '—'
      const list = byLabel.get(label)
      if (list) list.push(r)
      else byLabel.set(label, [r])
    }
    for (const [label, rows] of byLabel) groups.push({ label, rows })
  } else {
    groups.push({ label: null, rows: sorted })
  }
  const shown = groups.flatMap((g) => g.rows)
  const totalMatches = shown.reduce((n, r) => n + r.hit.matches, 0)

  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  useEffect(() => setExpanded(new Set()), [q])

  const recents = pool.filter((s) => !s.archived && (!scoped || ticks.includes(s.projectId)))

  const recentRowsRef = useRef<HTMLDivElement>(null)
  const rowProbeRef = useRef<HTMLDivElement>(null)
  const rowHeight = useMeasuredRowHeight(rowProbeRef)
  const {
    first: rowLo,
    end: rowHi,
    padTop: rowPadTop,
    padBottom: rowPadBottom
  } = useRowWindow({ scrollRef: recentRowsRef, rowCount: recents.length, rowHeight })

  const navRows: NavRow[] = q
    ? shown.flatMap(({ hit }) =>
        visiblePassages(hit, expanded.has(hit.sessionId)).map((p) => ({
          sessionId: hit.sessionId,
          anchor: p.anchor,
          ordinal: hit.passages.indexOf(p)
        }))
      )
    : recents.map((s) => ({ sessionId: s.id }))
  const rowKey = (r: NavRow): string => `${r.sessionId}:${r.anchor ?? 'row'}`
  const cursor = useListCursor(navRows.map(rowKey))
  useEffect(() => cursor.select(null), [q, hits, ticks, arrange])
  const cur = Math.max(0, cursor.index)
  const selKey = navRows[cur] ? rowKey(navRows[cur]) : null

  const openNav = (row: NavRow): void => {
    if (row.anchor !== undefined) {
      nav('search-open-at', { sessionId: row.sessionId, anchor: row.anchor })
      void openAtPassage(row.sessionId, row.anchor, row.ordinal ?? 0).then(() => revealOpened(row.sessionId))
    } else {
      nav('search-open', { sessionId: row.sessionId })
      void openSearchHit(row.sessionId).then(() => revealOpened(row.sessionId))
    }
  }
  const openFirst = (hit: SearchHit): void => {
    nav('search-open-first', { sessionId: hit.sessionId })
    void openAtPassage(hit.sessionId, hit.passages[0]?.anchor ?? 0, 0).then(() => revealOpened(hit.sessionId))
  }

  const onListKey = (e: React.KeyboardEvent<HTMLElement>): void => {
    if (!isListKey(e)) return
    const t = e.target as HTMLElement
    if (t.closest('.dd')) return
    const inHero = !!t.closest('.search-field')
    if (!inHero && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
    if (!navRows.length) return
    if (e.key === 'Enter') {
      if (t.tagName === 'BUTTON') return
      const row = navRows[cur]
      if (row) {
        e.preventDefault()
        openNav(row)
      }
      return
    }
    e.preventDefault()
    if (inHero) e.currentTarget.focus({ preventScroll: true })
    cursor.to(e.key === 'ArrowDown' ? Math.min(cur + 1, navRows.length - 1) : Math.max(cur - 1, 0))
  }

  useEffect(() => {
    if (q || !recentRowsRef.current || rowHeight <= 0) return
    const el = recentRowsRef.current
    const top = cur * rowHeight
    const bottom = top + rowHeight
    if (top < el.scrollTop) el.scrollTop = top
    else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight
  }, [cur, q, rowHeight])

  useEffect(() => {
    if (selKey != null)
      document
        .querySelector('.search-surface .passage.sel, .search-surface .recent-row.sel')
        ?.scrollIntoView({ block: 'nearest' })
  }, [selKey, cur])

  const scopeName = ticks.map((id) => projectNameMap.get(id) ?? '—').join(' · ')

  const scopeMenu = <ScopeMenu pool={pool} projects={wsProjects} ticks={ticks} onChange={setScope} />

  return (
    <div className="search-surface" tabIndex={-1} onKeyDown={onListKey}>
      <div className="searchbody">
        <div className="searchcol">
          <div className="search-head">
            <div className="search-field">
              <Search />
              <input
                type="text"
                placeholder="Search every session"
                aria-label="Search all sessions"
                value={query}
                autoFocus
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && query && !isComposing(e)) {
                    e.preventDefault()
                    e.stopPropagation()
                    setQuery('')
                  }
                }}
              />
            </div>
          </div>

          {q ? (
            <div
              className="results"
              data-va-read
              data-va-surface="search"
              data-va-verbs="copy quote aside"
              data-va-src-hint="session · passage"
            >
              <div className="controls">
                {scopeMenu}
                {shown.length > 0 && (
                  <span className="count">
                    {totalMatches} match{totalMatches === 1 ? '' : 'es'} in {shown.length} session
                    {shown.length === 1 ? '' : 's'}
                  </span>
                )}
                <ArrangeMenu value={arrange} onChange={setArrange} />
              </div>

              {groups.map((g) => (
                <div key={g.label ?? 'all'}>
                  {g.label != null && g.rows.length > 0 && (
                    <div className="group-head">
                      <span className="lbl">{g.label}</span>
                      <span className="n">
                        {g.rows.length} session{g.rows.length === 1 ? '' : 's'}
                      </span>
                    </div>
                  )}
                  {g.rows.map(({ hit, session }) => (
                    <HitCard
                      key={session.id}
                      hit={hit}
                      session={session}
                      project={projectNameMap.get(session.projectId)}
                      status={statuses[session.id] ?? session.status}
                      isOpen={expanded.has(hit.sessionId)}
                      marked={marked}
                      selKey={selKey}
                      q={q}
                      onOpen={openNav}
                      onOpenFirst={() => openFirst(hit)}
                      onExpand={() => setExpanded((s) => new Set(s).add(hit.sessionId))}
                    />
                  ))}
                </div>
              ))}

              {hits != null && shown.length === 0 && scoped && elsewhere && (
                <div className="scope-empty">
                  <div className="degrade">
                    <span className="degrade-ico">
                      <Search />
                    </span>
                    <p className="degrade-msg">
                      No matches for <b>“{q}”</b> in <b>{scopeName}</b>.
                    </p>
                    <div className="degrade-meta">It matches in other projects.</div>
                    <div className="degrade-act">
                      <button className="degrade-link" onClick={() => setScope([])}>
                        Search all projects
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {hits != null && shown.length === 0 && !(scoped && elsewhere) && (
                <div className="search-empty">
                  <div className="degrade">
                    <span className="degrade-ico">
                      <Search />
                    </span>
                    <p className="degrade-msg">
                      No matches for <b>“{q}”</b> in any session.
                    </p>
                    <div className="degrade-meta">
                      Searched {pool.length} session{pool.length === 1 ? '' : 's'} in{' '}
                      {poolProjectCount} project{poolProjectCount === 1 ? '' : 's'}
                    </div>
                    <div className="degrade-act">
                      <button className="degrade-link" onClick={() => setQuery('')}>
                        Clear the search
                      </button>
                      <FactDot />
                      or try a shorter term
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="recents">
              <div className="controls">
                {scopeMenu}
                <span className="lbl">Recent sessions</span>
              </div>
              {recents.length === 0 ? (
                <p className="hist-empty">
                  {scoped ? 'No sessions in these projects.' : 'No sessions yet — start one from New session.'}
                </p>
              ) : (
                <div className="recent-rows" ref={recentRowsRef}>
                  <div ref={rowProbeRef} className="recent-row" aria-hidden style={PROBE}>
                    <span className="s-dot" />
                    <b>·</b>
                  </div>
                  {rowPadTop > 0 && <div aria-hidden style={{ height: rowPadTop }} />}
                  {recents.slice(rowLo, rowHi).map((s, k) => {
                    const i = rowLo + k
                    return (
                      <button
                        key={s.id}
                        className={`recent-row${i === cur ? ' sel' : ''}`}
                        onClick={() => openNav({ sessionId: s.id })}
                      >
                        <span className={`s-dot ${dotClass(statuses[s.id] ?? s.status)}`} />
                        <b>{s.title}</b>
                        {marked && <EngineMark engine={sessionEngine(s)} className="h-eng" />}
                        <span className="when">{sessionFact(projectNameMap.get(s.projectId), s)}</span>
                      </button>
                    )
                  })}
                  {rowPadBottom > 0 && <div aria-hidden style={{ height: rowPadBottom }} />}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

    </div>
  )
}
