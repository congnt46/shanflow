// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState, type RefObject } from 'react'
import type { FileContent } from '@shared/protocol'
import { FileFindBar } from '../components/FileFindBar'
import type { RenderedKind } from './FileBody'
import { FindBar } from './FindBar'
import { useFileFind, type FileFind } from './fileFind'

interface Face {
  content: FileContent | undefined
  rk: RenderedKind | null
  raw: boolean
  preview: boolean
}

export interface ViewerFind {
  text: FileFind | undefined
  pageOpen: boolean
  isOpen: boolean
  open(): void
  close(): void
}

export function useViewerFind({ content, rk, raw, preview }: Face, bodyRef: RefObject<HTMLElement | null>): ViewerFind {
  const [pageOpen, setPageOpen] = useState(false)
  const isCode = content?.kind === 'text' && rk !== 'markdown' && (rk == null || (rk === 'html' ? !preview : raw))
  const find = useFileFind(isCode ? content.text : undefined, bodyRef)
  if (!isCode)
    return { text: undefined, pageOpen, isOpen: pageOpen, open: () => setPageOpen(true), close: () => setPageOpen(false) }
  return { text: find, pageOpen: false, isOpen: find.open, open: () => find.openWith(find.query), close: find.close }
}

export function ViewerFindBar({ find }: { find: ViewerFind }): React.JSX.Element | null {
  if (find.pageOpen) return <FindBar onClose={find.close} />
  const text = find.text
  if (!text?.open) return null
  return (
    <FileFindBar
      query={text.query}
      count={text.count}
      onQuery={text.setQuery}
      onNext={text.next}
      onPrev={text.prev}
      onClose={text.close}
    />
  )
}
