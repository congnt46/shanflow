// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef } from 'react'
import type { ThreadItem } from '../../../store'
import { blockKey } from '../blocks'
import { useFollow } from './useFollow'
import { useThreadWindow } from './useThreadWindow'
import { SHOW_TURN_STICKY, turnAtTop, usePromptJump, useStickyTurn } from './useStickyTurn'
import { useThreadNav } from './useThreadNav'
import { useThreadScrollbar } from './useThreadScrollbar'
import { promptBefore } from './passage'
import type { ThreadBlocks } from './useThreadBlocks'

export function useThreadScroll(sessionId: string, items: ThreadItem[], live: boolean, view: ThreadBlocks) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const colRef = useRef<HTMLDivElement>(null)

  const { follow, atBottom, onScrollUpdate } = useFollow(scrollRef, colRef, sessionId, live)
  const { loadEarlier, revealItem, scrolledTo, showWhole } = useThreadWindow(scrollRef, follow, view)
  const sticky = useStickyTurn(sessionId, items, follow)
  const onKeyDown = useThreadNav(follow)
  useThreadScrollbar(scrollRef, (dy) => {
    if (dy < 0) follow.release('wheel')
  })

  const jumpToPrompt = (): void => {
    sticky.collapse()
    const first = view.blocks[0]
    const id = turnAtTop(scrollRef.current!) ?? promptBefore(items, first && blockKey(first))
    if (id) revealItem(id, { smooth: true })
  }
  usePromptJump(jumpToPrompt)

  const onScroll = (): void => {
    const el = scrollRef.current!
    scrolledTo(el.scrollTop, onScrollUpdate())
    if (SHOW_TURN_STICKY) sticky.updateSticky(el, view.start)
  }

  return [
    scrollRef,
    colRef,
    {
      onScroll,
      onKeyDown,
      atBottom,
      scrollToBottom: () => follow.engage('latest'),
      revealElement: follow.revealElement,
      revealItem,
      jumpToPrompt,
      loadEarlier,
      showWhole,
      sticky
    }
  ] as const
}
