// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../../../store'
import { TERM_BOTTOM_FLOOR } from '../../../store/slices/term-layout'
import { docZoom } from '../../../fontScale'
import { DragEdge } from '../../lib/placement/DragEdge'

const WIDE_PX = 640
const THREAD_KEEP_PX = 160

const windowEl = (): HTMLElement | null => document.querySelector<HTMLElement>('.window')

function stopPx(now: number): number {
  const thread = document.querySelector<HTMLElement>('.main .thread')
  if (!thread) return now
  return now + thread.getBoundingClientRect().height / docZoom() - THREAD_KEEP_PX
}

export function TermBottomFrame({ children }: { children: (wide: boolean) => ReactNode }): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const kept = useStore((s) => s.termBottomH)
  const setKept = useStore((s) => s.setTermBottomH)
  const [stop, setStop] = useState(Number.POSITIVE_INFINITY)
  const [wide, setWide] = useState(true)
  const h = Math.round(Math.max(TERM_BOTTOM_FLOOR, Math.min(kept, stop)))
  const hRef = useRef(h)
  hRef.current = h

  useLayoutEffect(() => windowEl()?.style.setProperty('--term-bottom', `${h}px`), [h])
  useEffect(
    () => () => {
      windowEl()?.style.removeProperty('--term-bottom')
    },
    []
  )

  useLayoutEffect(() => {
    const frame = ref.current!
    const measure = (): void => {
      setStop(stopPx(hRef.current))
      setWide(frame.getBoundingClientRect().width / docZoom() >= WIDE_PX)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(frame)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  return (
    <div ref={ref} className="term-bottom" style={{ height: h }}>
      <DragEdge
        side="top"
        className="term-hedge"
        label="Resize the Terminal"
        min={() => TERM_BOTTOM_FLOOR}
        max={() => stopPx(hRef.current)}
        width={() => hRef.current}
        set={setKept}
      />
      {children(wide)}
    </div>
  )
}
