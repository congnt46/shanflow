// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { FileContent, FileOpenRequest, FileViewerKind, ViewerProject } from '@shared/protocol'
import { trace } from '../components/lib/trace'
import { ViewActionBar, useViewActions } from '../components/lib/ViewActions'
import { copyText } from '../components/lib/clipboard'
import {
  FileBody,
  baseName,
  inlineContent,
  paneOwnsZoom,
  renderedKind
} from './FileBody'
import { formatBytes } from './bytes'
import { FactDot } from '../components/lib/FactDot'
import { ViewerFindBar, useViewerFind } from './ViewerFind'
import { useContentZoom } from './useContentZoom'
import { ZoomBadge } from './ZoomBadge'
import { ZoomPill } from './ImageTools'
import { useImageZoom } from './useImageZoom'
import { useKeyRouter } from '../shortcuts/useKeyRouter'
import { VIEWER_BINDINGS, viewerEscape } from '../shortcuts/window-bindings'
import { MaximizeButton } from '../components/lib/placement/MaximizeButton'
import { WindowSplit } from './WindowSplit'
import { FacesPair } from './FacesPair'
import { BranchCompare } from './BranchCompare'
import { CompareGlyph } from '../components/sidebar/menu-glyphs'
import { useReaderPrefs } from '../components/review/TimePointReader'

const log = trace('fileviewer')

interface Tab {
  id: string
  path: string
  line?: number | undefined
  content?: FileContent | undefined
  raw: boolean
  preview: boolean
  inline?: boolean | undefined
  compare?: string | undefined
}

const compareId = (path: string, branch: string): string => `${path}\0vs\0${branch}`

export function FileViewerApp(): React.JSX.Element {
  const [tabs, setTabs] = useState<Tab[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [project, setProject] = useState<ViewerProject | null>(null)
  const [maximized, setMaximized] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)

  const active = tabs.find((t) => t.id === activeId) ?? null
  const comparing = active?.compare != null
  const prefs = useReaderPrefs()
  const content = comparing ? undefined : active?.content
  const rk = active ? renderedKind(content, active.path) : null
  const isMd = rk === 'markdown'
  const isHtml = rk === 'html'
  const { zoom, reset: resetZoom, step: stepZoom, style: zoomStyle } = useContentZoom(
    bodyRef,
    undefined,
    !paneOwnsZoom(content, rk, active?.raw ?? false, active?.preview ?? false)
  )
  const image = useImageZoom(bodyRef, activeId ?? '')
  const picture = content?.kind === 'image'
  const find = useViewerFind({ content, rk, raw: !!active?.raw, preview: !!active?.preview }, bodyRef)

  async function openTab(req: FileOpenRequest & { path: string }): Promise<void> {
    {
      const id = req.inline?.id ?? req.path
      const seeded = req.inline ? inlineContent(req.path, req.inline) : undefined
      log('open', { path: req.path, line: req.line, ...(req.inline ? { inline: id } : {}) })
      setTabs((prev) =>
        prev.some((t) => t.id === id)
          ? prev.map((t) => (t.id === id ? { ...t, line: req.line } : t))
          : [
              ...prev,
              {
                id,
                path: req.path,
                line: req.line,
                raw: false,
                preview: false,
                inline: !!req.inline,
                content: seeded
              }
            ]
      )
      setActiveId(id)
      if (req.inline) return
      const content = await window.api.readFile(req.path, req.line)
      if (content.kind === 'missing')
        log.error('load', { path: req.path, kind: content.kind })
      else log('load', { path: req.path, kind: content.kind, lang: content.lang })
      setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, content, line: req.line } : t)))
    }
  }

  useEffect(() => {
    const off = window.api.onFileOpen((req: FileOpenRequest) => {
      if (req.project) setProject(req.project)
      if (req.path) void openTab({ ...req, path: req.path })
    })
    window.api.fileViewerReady()
    return off
  }, [])

  const watched = useRef<Set<string>>(new Set())
  useEffect(() => {
    reconcileWatchers(
      new Set(tabs.filter((t) => !t.inline).map((t) => t.path)),
      watched.current,
      (p) =>
        void window.api.watchViewerFile(p).catch(() => {
          watched.current.delete(p)
        }),
      (p) =>
        void window.api.unwatchViewerFile(p).catch(() => {
          watched.current.add(p)
        })
    )
  }, [tabs])

  useEffect(
    () =>
      window.api.onFileChanged(async ({ path }) => {
        if (!watched.current.has(path)) return
        const content = await window.api.readFile(path)
        log('live-refresh', { path, kind: content.kind })
        setTabs((prev) => prev.map((t) => (t.path === path && !t.inline ? { ...t, content } : t)))
      }),
    []
  )

  useEffect(() => {
    const strip = stripRef.current!
    const reveal = (): void => {
      const tab = strip.querySelector<HTMLElement>('.fv-tab.active')
      if (!tab) return
      if (tab.offsetLeft < strip.scrollLeft) strip.scrollLeft = tab.offsetLeft
      else if (tab.offsetLeft + tab.offsetWidth > strip.scrollLeft + strip.clientWidth)
        strip.scrollLeft = tab.offsetLeft + tab.offsetWidth - strip.clientWidth
    }
    reveal()
    const ro = new ResizeObserver(reveal)
    ro.observe(strip)
    return () => ro.disconnect()
  }, [activeId, tabs.length])

  function openCompare(path: string, branch: string): void {
    const id = compareId(path, branch)
    log('compare', { path })
    setTabs((prev) => {
      if (prev.some((t) => t.id === id)) return prev
      const tab: Tab = { id, path, raw: false, preview: false, compare: branch }
      const own = prev.findIndex((t) => t.path === path && !t.compare)
      return own < 0 ? [...prev, tab] : [...prev.slice(0, own + 1), tab, ...prev.slice(own + 1)]
    })
    setActiveId(id)
  }

  function selectTab(id: string): void {
    setActiveId(id)
  }

  function closeTab(id: string | null): void {
    const idx = tabs.findIndex((t) => t.id === id)
    const next = tabs.filter((t) => t.id !== id)
    if (next.length === 0 && (!project || tabs.length === 0)) {
      window.close()
      return
    }
    setTabs(next)
    if (id === activeId) setActiveId(next[Math.min(idx, next.length - 1)]?.id ?? null)
  }

  useKeyRouter(
    VIEWER_BINDINGS,
    {
      findOpen: find.isOpen,
      tabIds: tabs.map((t) => t.id),
      activeTab: activeId,
      selectTab,
      openFind: find.open,
      closeFind: find.close,
      resetZoom: picture ? image.toFit : resetZoom,
      stepZoom: picture ? image.step : stepZoom,
      closeTab: () => closeTab(activeId),
      maximized,
      restore: () => setMaximized(false)
    },
    viewerEscape
  )

  function setRaw(id: string, raw: boolean): void {
    log('view-mode', { path: id, mode: raw ? 'raw' : 'rendered' })
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, raw } : t)))
  }

  function setPreview(id: string, preview: boolean): void {
    log('view-mode', { path: id, mode: preview ? 'html-preview' : 'html-code' })
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, preview } : t)))
  }

  const va = useViewActions({
    surface: 'fileviewer',
    selectionRoot: bodyRef,
    base: () => content?.text || '',
    envelope: () => (active?.line != null ? `${active.path}:${active.line}` : (active?.path ?? ''))
  })

  return (
    <section
      className={['fv-window', isMd && 'is-md', isHtml && 'is-html'].filter(Boolean).join(' ')}
      role="dialog"
      aria-label="File viewer"
    >
      <WindowSplit
        project={project}
        maximized={maximized}
        openPath={active?.path ?? null}
        onOpen={(path) => void openTab({ path })}
        onCompare={openCompare}
        onHistory={(path, commit) => void window.api.toMainWindow({ kind: 'file-commit', path, commit })}
        bar={
          <>
            <div ref={stripRef} className="fv-tabstrip" role="tablist" aria-label="Open files">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  className={t.id === activeId ? 'fv-tab active no-drag' : 'fv-tab no-drag'}
                  role="tab"
                  aria-selected={t.id === activeId}
                  data-tip={t.compare != null ? `${t.path} vs ${t.compare}` : t.path}
                  onClick={() => selectTab(t.id)}
                >
                  {t.compare != null ? <CompareGlyph className="ficon" /> : <TabIcon kind={t.content?.kind} />}
                  <span className="fv-tabname">{baseName(t.path)}</span>
                  {t.compare != null && (
                    <span className="fv-tab-vs">
                      vs <code>{t.compare}</code>
                    </span>
                  )}
                  <span
                    className="fv-tab-x"
                    role="button"
                    aria-label="Close tab"
                    data-tip="Close tab"
                    onClick={(e) => {
                      e.stopPropagation()
                      closeTab(t.id)
                    }}
                  >
                    <svg fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path d="m6 6 12 12M18 6 6 18" />
                    </svg>
                  </span>
                </button>
              ))}
            </div>
            {active && (
              <div className="fv-acts no-drag">
                {rk && (
                  <FacesPair
                    rule={false}
                    rendered={isHtml ? active.preview : !active.raw}
                    onShow={(r) => (isHtml ? setPreview(active.id, r) : setRaw(active.id, !r))}
                  />
                )}
                {content?.kind === 'text' && (
                  <ViewActionBar
                    va={va}
                    verbs={[{ verb: 'copy', title: 'Copy', run: copyText }]}
                    srcTitle="Include source"
                    iconOnly
                  />
                )}
                {project && (
                  <>
                    {!comparing && <span className="qv-rule" aria-hidden="true" />}
                    <MaximizeButton maximized={maximized} onToggle={() => setMaximized((m) => !m)} />
                  </>
                )}
              </div>
            )}
          </>
        }
      >
        {active?.compare != null && (
          <div className="fv-bodywrap fv-cmp">
            <BranchCompare
              path={active.path}
              branch={active.compare}
              stamp={active.content}
              prefs={prefs}
              onOpenAt={(line) => void openTab({ path: active.path, line })}
            />
          </div>
        )}
        <div className="fv-bodywrap" hidden={comparing}>
          <div className="fv-body" ref={bodyRef}>
            <ViewerFindBar find={find} />
            {active && !comparing && (
              <div className="fv-zoom" style={zoomStyle}>
                <FileBody
                  content={active.content}
                  path={active.path}
                  raw={active.raw}
                  preview={active.preview}
                  scrollRef={bodyRef}
                  find={find.text}
                  canWebview
                  noVirtual={zoom !== 1}
                  image={image}
                  imageTools
                />
              </div>
            )}
          </div>
          {active && <ZoomBadge zoom={zoom} onReset={resetZoom} />}
          {picture && <ZoomPill zoom={image} />}
        </div>

        {active && !comparing && content && <StatusBar tab={active} content={content} />}
      </WindowSplit>
    </section>
  )
}

function StatusBar({ tab, content }: { tab: Tab; content: FileContent }): React.JSX.Element | null {
  const isText = content.kind === 'text'
  if (isText && tab.line == null && !content.truncated) return null
  return (
    <div className="fv-status">
      {isText && tab.line != null && <span className="pos">Ln {tab.line}</span>}
      {content.kind === 'image' && content.size != null && (
        <span>
          Image
          <FactDot />
          {formatBytes(content.size)}
        </span>
      )}
      {content.kind === 'binary' && (
        <span>
          Binary
          {content.size != null && (
            <>
              <FactDot />
              {formatBytes(content.size)}
            </>
          )}
        </span>
      )}
      {content.kind === 'missing' && <span>File not found</span>}
      {isText && content.truncated && <span>truncated</span>}
    </div>
  )
}

export function reconcileWatchers(
  open: Set<string>,
  watched: Set<string>,
  watch: (path: string) => void,
  unwatch: (path: string) => void
): void {
  for (const p of open) {
    if (!watched.has(p)) {
      watched.add(p)
      watch(p)
    }
  }
  for (const p of [...watched]) {
    if (!open.has(p)) {
      watched.delete(p)
      unwatch(p)
    }
  }
}

function TabIcon({ kind }: { kind?: FileViewerKind | undefined }): React.JSX.Element {
  if (kind === 'image' || kind === 'binary') {
    return (
      <svg className="ficon" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="9" cy="9" r="2" />
        <path d="m21 15-3.6-3.6a2 2 0 0 0-2.8 0L6 20" />
      </svg>
    )
  }
  return (
    <svg className="ficon" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
    </svg>
  )
}

