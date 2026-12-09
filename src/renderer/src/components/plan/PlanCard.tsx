// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import { SeatToggle } from '../thread/gates/QuestionPrompt'
import { PlanMark, PlanRows, planCount } from './PlanRows'
import { planLineUp, shownPlanItem } from '../thread/turn/band-derive'

export function PlanCard({ sessionId, draining }: { sessionId: string; draining?: boolean | undefined }) {
  const live = useStore((s) => planLineUp(s, sessionId))
  const plan = useStore((s) => shownPlanItem(s, sessionId))
  const shutFor = useStore((s) => s.planShut[sessionId])
  if (!plan || plan.steps.length === 0 || (!live && !draining)) return null
  const shut = shutFor === plan.id
  const { done, total } = planCount(plan.steps)
  const count = `${done} of ${total}`
  const toggle = (): void => useStore.getState().setPlanShut(sessionId, shut ? undefined : plan.id)
  const label = `Plan, ${count} done`
  if (shut) {
    const now = plan.steps.find((s) => s.status === 'in-progress') ?? plan.steps.find((s) => s.status === 'pending')
    return (
      <div className="dc plan-card shut" role="group" aria-label={label}>
        <div className="pl-shut" onClick={toggle}>
          {now && <PlanMark status={now.status} />}
          <span className="pl-now">{now?.text ?? 'Plan'}</span>
          <span className="pl-ct">{count}</span>
          <SeatToggle shut onToggle={toggle} />
        </div>
      </div>
    )
  }
  return (
    <div className="dc plan-card" role="group" aria-label={label}>
      <div className="pl-h" onClick={toggle}>
        <span>Plan · {count}</span>
        <SeatToggle shut={false} onToggle={toggle} />
      </div>
      <PlanRows steps={plan.steps} />
    </div>
  )
}
