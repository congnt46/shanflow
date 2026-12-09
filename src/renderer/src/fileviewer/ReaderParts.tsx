// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import { trace } from '../components/lib/trace'
import { Check } from '../components/icons'
import { RailMenu, type MenuPos } from '../components/sidebar/RailMenu'
import { FileBody, baseName, paneOwnsZoom } from './FileBody'
import { FileFindBar } from '../components/FileFindBar'
import { isActualSize, useContentZoom } from './useContentZoom'
import { ZoomBadge } from './ZoomBadge'
import { ZoomPill } from './ImageTools'
import type { ImageZoom } from './useImageZoom'
import { readerFindKey, type FileReader } from './useFileReader'
import { useGitLines } from './useGitLines'
import { GitWord, gitClass, gitMarkOf, gitPathTip } from '../components/lib/gitStatus'
import { useGitFiles } from '../components/lib/useGitFiles'
import { FacesPair } from './FacesPair'

const log = trace('fileviewer')

export function Breadcrumb({ path }: { path: string }): React.JSX.Element {
  const mark = gitMarkOf(useGitFiles()(path))
  const name = path.split('/').filter(Boolean).pop()
  return (
    <div className="glance-path" data-tip={gitPathTip(path, mark)}>
      <b className={gitClass(mark)}>{name || baseName(path)}</b>
      <GitWord mark={mark} />
    </div>
  )
}

export function ReaderFaces({ reader, rule = true }: { reader: FileReader; rule?: boolean }): React.JSX.Element | null {
  const { rk, isHtml, raw, setRaw, preview, setPreview } = reader
  if (!rk) return null
  const show = (asRendered: boolean): void => {
    log('glance-view-mode', { mode: asRendered ? 'rendered' : 'raw' })
    if (isHtml) setPreview(asRendered)
    else setRaw(!asRendered)
  }
  return <FacesPair rendered={isHtml ? preview : !raw} onShow={show} rule={rule} />
}

export function ReaderBody({
  reader,
  image,
  imageTools,
  onOpenWindow
}: {
  reader: FileReader
  image: ImageZoom
  imageTools?: boolean | undefined
  onOpenWindow: () => void
}): React.JSX.Element {
  const { content, path, raw, preview, rk, bodyRef, find, isCode, wrap, toggleWrap, canWrap, stale } = reader
  const [menu, setMenu] = useState<MenuPos | null>(null)
  const git = useGitLines(path, stale ? undefined : content)
  const zoomOff = paneOwnsZoom(content, rk, raw, preview)
  const { zoom, reset: resetZoom, style: zoomStyle } = useContentZoom(bodyRef, path, !zoomOff)
  const picture = content?.kind === 'image'

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (picture && image.key(e)) return
    if (isCode) readerFindKey(e, find)
    if (e.defaultPrevented || zoom === 1 || !isActualSize(e)) return
    e.preventDefault()
    resetZoom()
  }

  return (
    <div className="glance-bodywrap">
      {stale && (
        <div className="fv-stale" role="status">
          File changed on disk ·{' '}
          <button type="button" onClick={reader.reload}>
            Reload
          </button>
        </div>
      )}
      <div
        className="glance-body"
        ref={bodyRef}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        data-src-path={path}
        onContextMenu={(e) => {
          if (!canWrap) return
          e.preventDefault()
          setMenu({ x: e.clientX, y: e.clientY })
        }}
      >
        {find.open && (
          <FileFindBar
            query={find.query}
            count={find.count}
            onQuery={find.setQuery}
            onNext={find.next}
            onPrev={find.prev}
            onClose={find.close}
          />
        )}
        <div className="glance-zoom" style={zoomStyle}>
          <FileBody
            content={content}
            path={path}
            raw={raw}
            preview={preview}
            wrap={wrap}
            scrollRef={bodyRef}
            find={isCode ? { byLine: find.byLine, activeLine: find.activeLine } : undefined}
            onOpenWindow={onOpenWindow}
            noVirtual={zoom !== 1}
            git={git}
            image={image}
            imageTools={imageTools}
          />
        </div>
        {menu && (
          <RailMenu pos={menu} onClose={() => setMenu(null)} className="in-file">
            <button
              role="menuitemcheckbox"
              aria-checked={wrap}
              onClick={() => {
                log('glance-wrap', { path, wrap: !wrap })
                toggleWrap()
              }}
            >
              Wrap long lines
              {wrap && <Check className="rm-cur" />}
            </button>
          </RailMenu>
        )}
      </div>
      <ZoomBadge zoom={zoom} onReset={resetZoom} className="glance-zoom-badge" />
      {picture && <ZoomPill zoom={image} />}
    </div>
  )
}
