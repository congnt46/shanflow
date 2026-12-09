// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef } from 'react'
import type { ScheduleView } from '@shared/protocol'
import { RailMenu, type MenuPos } from '../sidebar/RailMenu'
import { useReturnFocus } from './focus'
import { isRepeat, useScheduleActions } from './schedule-actions'

export function ScheduleMenu({
  view,
  pos,
  onClose,
  onDelete,
  trigger,
  page = false
}: {
  view: ScheduleView
  pos: MenuPos
  onClose: () => void
  onDelete: () => void
  trigger: React.RefObject<HTMLButtonElement | null>
  page?: boolean
}) {
  const act = useScheduleActions()
  const ref = useRef<HTMLDivElement>(null)
  const opener = useReturnFocus()
  useEffect(() => ref.current?.querySelector('button')?.focus(), [])
  const item = (label: string, run: () => void, danger = false) => (
    <button
      type="button"
      role="menuitem"
      className={danger ? 'danger' : undefined}
      onClick={() => {
        opener?.focus()
        onClose()
        run()
      }}
    >
      {label}
    </button>
  )
  const pause = item(view.enabled ? 'Pause' : 'Resume', () => act.setEnabled(view, !view.enabled))
  return (
    <RailMenu pos={pos} onClose={onClose} className="sch-menu" menuRef={ref} alsoInside={[trigger]}>
      <div role="menu" aria-label="Schedule actions">
        {isRepeat(view) ? (
          <>
            {item('Open session', () => act.openRepeat(view))}
            {!page && pause}
            {!page && item('Edit…', () => act.edit(view))}
            <div className="rail-div" />
            {item('Stop', () => act.stop(view), true)}
          </>
        ) : (
          <>
            {!page && item(view.running ? 'Open run' : 'Run now', () => act.runNow(view))}
            {!page && pause}
            {!page && item('Edit…', () => act.edit(view))}
            {item('Duplicate', () => act.duplicate(view))}
            <div className="rail-div" />
            {item('Delete…', onDelete, true)}
          </>
        )}
      </div>
    </RailMenu>
  )
}

export const menuUnder = (el: HTMLElement): MenuPos => {
  const r = el.getBoundingClientRect()
  return { x: r.left, y: r.bottom }
}
