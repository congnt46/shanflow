// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PlanStep } from '@shared/protocol'
import type { ThreadItem } from '../../store'
import { PlanSession } from './PlanSession'

export function PlanMark({ status }: { status: PlanStep['status'] }) {
  return (
    <svg viewBox="0 0 14 14" fill="none" strokeWidth={1.5} aria-hidden="true">
      {status === 'in-progress' ? (
        <>
          <circle cx="7" cy="7" r="5.25" />
          <path d="M7 4.3V7l1.8 1.2" />
        </>
      ) : (
        <circle cx="7" cy="7" r="5.5" />
      )}
      {status === 'done' && (
        <path d="M4.6 7.1l1.7 1.7 3.2-3.5" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  )
}

const ROW_CLASS: Record<PlanStep['status'], string> = { done: 'done', 'in-progress': 'now', pending: 'pending' }

export function PlanRows({ steps }: { steps: PlanStep[] }) {
  return (
    <>
      {steps.map((s) => (
        <div key={s.id} className={`task-row ${ROW_CLASS[s.status]}`} data-step={s.id}>
          <PlanMark status={s.status} />
          <span className="t">
            {s.text}
            {s.session && <PlanSession name={s.session} />}
          </span>
        </div>
      ))}
    </>
  )
}

export function planCount(steps: PlanStep[]): { done: number; total: number } {
  return { done: steps.filter((s) => s.status === 'done').length, total: steps.length }
}

const isPlan = (it: ThreadItem): boolean => it.role === 'plan'

export const withoutPlans = (items: ThreadItem[]): ThreadItem[] =>
  items.some(isPlan) ? items.filter((it) => !isPlan(it)) : items
