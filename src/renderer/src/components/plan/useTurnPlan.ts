// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore, type ThreadItem } from '../../store'
import { useThreadSession } from '../thread/thread-engine'
import { withoutPlans } from './PlanRows'
import { planLineUp, shownPlanItem } from '../thread/turn/band-derive'

export function useTurnPlan(items: ThreadItem[], draining: boolean): ThreadItem[] {
  const sid = useThreadSession()
  const holds = items.some((it) => it.role === 'plan')
  const live = useStore((s) =>
    holds && (draining || planLineUp(s, sid)) ? shownPlanItem(s, sid)?.id : undefined
  )
  return live !== undefined && items.some((it) => it.id === live) ? withoutPlans(items) : items
}
