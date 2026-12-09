// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useRef } from 'react'
import { useStore, type ThreadItem } from '../../store'
import { trace } from '../lib/trace'

const log = trace('composer')

export function usePromptHistory<D>(io: {
  stash(): D
  unstash(draft: D): void
  setText(v: string): void
}): {
  navHistory(dir: number): boolean
  atLive(): boolean
  reset(): void
} {
  const histOffset = useRef(0)
  const draft = useRef<D | null>(null)

  function getHistory(): string[] {
    const s = useStore.getState()
    const t = s.activeId ? s.threads[s.activeId] : undefined
    const sent = (t ?? [])
      .filter((i): i is Extract<ThreadItem, { role: 'user' }> => i.role === 'user')
      .filter((i) => !i.from)
    const unsent = s.activeId ? (s.unsentPrompts[s.activeId] ?? []) : []
    if (!unsent.length) return sent.map((i) => i.text)
    return [...sent.map((i) => ({ text: i.text, at: i.at ?? 0 })), ...unsent]
      .sort((a, b) => a.at - b.at)
      .map((i) => i.text)
  }

  function navHistory(dir: number): boolean {
    const history = getHistory()
    if (!history.length) return false
    let off = histOffset.current
    if (off === 0 && dir > 0) draft.current = io.stash()
    off = dir > 0 ? Math.min(history.length, off + 1) : Math.max(0, off - 1)
    histOffset.current = off
    log('history-nav', { dir: dir > 0 ? 'up' : 'down', offset: off, total: history.length })
    if (off === 0) io.unstash(draft.current as D)
    else io.setText(history[history.length - off] ?? '')
    return true
  }

  const atLive = useCallback(() => histOffset.current === 0, [])
  const reset = useCallback(() => {
    histOffset.current = 0
    draft.current = null
  }, [])

  return { navHistory, atLive, reset }
}
