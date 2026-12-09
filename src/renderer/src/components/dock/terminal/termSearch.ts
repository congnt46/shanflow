// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Terminal } from '@xterm/xterm'
import { SearchAddon, type ISearchOptions } from '@xterm/addon-search'
import { termFindInk } from './termTheme'

export interface TermFindResult {
  index: number
  count: number
}

export interface TermSearch {
  find(query: string, dir: 1 | -1, typed?: boolean): void
  clear(): void
  onResults(cb: (r: TermFindResult) => void): () => void
}

type Decorations = NonNullable<ISearchOptions['decorations']>

function mixHex(a: string, b: string, t: number): string {
  const ch = (hex: string, i: number): number => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16)
  const mix = (i: number): string => Math.round(ch(a, i) * t + ch(b, i) * (1 - t)).toString(16).padStart(2, '0')
  return `#${mix(0)}${mix(1)}${mix(2)}`
}

function matchColors(): Decorations {
  const ink = termFindInk()
  return {
    matchBackground: mixHex(ink.fill, ink.bg, ink.match),
    activeMatchBackground: mixHex(ink.fill, ink.bg, ink.active),
    activeMatchBorder: ink.fill,
    matchOverviewRuler: ink.fill,
    activeMatchColorOverviewRuler: ink.fill
  }
}

export function createTermSearch(term: Terminal): TermSearch {
  const addon = new SearchAddon()
  term.loadAddon(addon)
  return {
    find: (query, dir, typed = false) => {
      const decorations = matchColors()
      if (dir > 0) addon.findNext(query, { decorations, incremental: typed })
      else addon.findPrevious(query, { decorations })
    },
    clear: () => addon.clearDecorations(),
    onResults: (cb) => {
      const d = addon.onDidChangeResults((r) => cb({ index: r.resultIndex, count: r.resultCount }))
      return () => d.dispose()
    }
  }
}
