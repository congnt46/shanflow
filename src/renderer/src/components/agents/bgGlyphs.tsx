// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useLayoutEffect, useRef } from 'react'
import type { TaskKind } from '../../tasks/task-kind'

const EQ_PERIOD_MS = 1100

function joinBeat(el: HTMLElement, startedAt: number): void {
  el.style.setProperty('--eq-at', `${-(startedAt % EQ_PERIOD_MS)}ms`)
}

export function EqBars() {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    joinBeat(el, performance.now())
    const onStart = (e: Event): void => {
      const start = (e.target as Element).getAnimations()[0]?.startTime
      joinBeat(el, typeof start === 'number' ? start : performance.now())
    }
    el.addEventListener('animationstart', onStart)
    return () => el.removeEventListener('animationstart', onStart)
  }, [])
  return (
    <span ref={ref} className="eq" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  )
}

export function PersonGlyph() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5}>
      <circle cx="8" cy="5" r="2.5" />
      <path d="M3 13.5c.7-2.5 2.6-4 5-4s4.3 1.5 5 4" />
    </svg>
  )
}

export function CommandGlyph() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" />
      <path d="M9.6 5 6.4 11" />
    </svg>
  )
}

function PromptGlyph() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5}>
      <path d="M3 4l4 4-4 4M8 12h5" />
    </svg>
  )
}

function WorkflowGlyph() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5}>
      <circle cx="4" cy="8" r="1.6" />
      <circle cx="12" cy="4.3" r="1.6" />
      <circle cx="12" cy="11.7" r="1.6" />
      <path d="M5.6 8 10.4 4.9M5.6 8 10.4 11.1" />
    </svg>
  )
}

function MonitorGlyph() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5}>
      <path d="M1.5 8S4 3.8 8 3.8 14.5 8 14.5 8 12 12.2 8 12.2 1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="2" />
    </svg>
  )
}

export function SpeciesMark({ kind }: { kind: TaskKind }) {
  switch (kind) {
    case 'command':
      return <PromptGlyph />
    case 'monitor':
      return <MonitorGlyph />
    case 'workflow':
      return <WorkflowGlyph />
    case 'subagent':
    case 'remote':
      return <PersonGlyph />
  }
}

export function GroupChev() {
  return (
    <svg className="grp-chev" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth={1.5}>
      <path d="M3 1.5L7 5l-4 3.5" />
    </svg>
  )
}

export function DoneTick() {
  return (
    <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M2 6.5L4.8 9 10 3.5" />
    </svg>
  )
}

export function FilterIcon({ filter }: { filter: 'all' | 'agent' | 'command' | 'monitor' | 'workflow' }) {
  if (filter !== 'all') return <SpeciesMark kind={filter === 'agent' ? 'subagent' : filter} />
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5}>
      <path d="M2.5 4.5h11M4.5 8h7M6.5 11.5h3" />
    </svg>
  )
}
