// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isSessionSend } from '@shared/tool-kind'
import type { ThreadItem } from './types'

type ActionThreadItem = Extract<ThreadItem, { role: 'action' }>

export function openSendCard(items: ThreadItem[], title: string | undefined): ActionThreadItem | undefined {
  const open = items.filter(
    (it): it is ActionThreadItem =>
      it.role === 'action' &&
      isSessionSend(it.card.tool) &&
      it.card.status === 'running' &&
      !it.card.parentId &&
      !it.send
  )
  return open.find((it) => it.card.headline === title) ?? open[0]
}

export function placeSendRecord(items: ThreadItem[], record: ThreadItem, targetTitle: string): ThreadItem[] {
  const at = items.findIndex((it) => it.role === 'confirm' && it.status === 'sent' && it.targetTitle === targetTitle)
  return at < 0 ? [...items, record] : items.with(at, record)
}
