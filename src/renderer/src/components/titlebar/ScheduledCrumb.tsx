// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import { keyTip } from '../lib/chords'
import { focusRowOnMount } from '../schedules/focus'
import { scheduleName } from '../schedules/schedule-actions'

export function ScheduledCrumb() {
  const task = useStore((s) => (s.view === 'schedules' && s.scheduleTaskId ? s.schedules.find((t) => t.id === s.scheduleTaskId) : undefined))
  const openSchedules = useStore((s) => s.openSchedules)
  if (!task) return null
  return (
    <>
      <button
        type="button"
        className="tb-parent no-drag"
        data-tip="Back"
        {...keyTip('browserBack')}
        onClick={() => {
          focusRowOnMount(task.id)
          openSchedules(null)
        }}
      >
        Scheduled
      </button>
      <span className="tb-sep" aria-hidden="true">
        /
      </span>
      <span className="tb-title-text">{scheduleName(task)}</span>
    </>
  )
}
