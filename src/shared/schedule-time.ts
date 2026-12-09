// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Cron } from 'croner'
import type { FrequencyText, ScheduleWhen } from './protocol'
import { describeWhen } from './schedule-cron-words'

export {
  describeWhen,
  formatClock,
  LAST_DAY,
  monthDayWords,
  presetCron,
  presetOf,
  weeklyOf,
  type SchedulePreset
} from './schedule-cron-words'

export const MIN_INTERVAL_MIN = 5
export const REPEAT_LIFETIME_MS = 7 * 24 * 3_600_000
export const CATCH_UP_WINDOW_MS = 7 * 24 * 3_600_000
export const LOOP_DEFAULT_MIN = 10
export const UNATTENDED_WAIT_MS = 45 * 60_000

const MINUTE_MS = 60_000
const DAY_MS = 24 * 3_600_000
const DAYS_PER_WEEK = 7
const CRON_FIELD_COUNT = 5
const FLOOR_SCAN_FIRES = 50
const NEXT_FIRES_SHOWN = 3
const FIRES_BETWEEN_MAX = 50
const FIRES_PER_DAY_MAX = 1440
const LOOP_UNIT_MIN: ReadonlyMap<string, number> = new Map([
  ['m', 1],
  ['h', 60],
  ['d', 1440]
])
const LOOP_INTERVAL_TOKEN = /^(\d+[a-z]\S*)(?:\s+|$)/i
const LOOP_INTERVAL = /^(\d+)([mhd])$/i
const LOOP_TRAILING_EVERY = /\bevery\s+\d+\s*[a-z]+\W*$/i

const TOO_OFTEN = `Nothing runs more often than every ${MIN_INTERVAL_MIN} minutes.`
const TIME_PASSED = 'That time has passed.'
const NEVER_RUNS = 'That schedule never runs.'
const CRON_SHAPE = 'A schedule needs 5 fields: minute hour day month weekday.'

type FireStepper = (after: number) => number | null

export function nextFire(when: ScheduleWhen, after: number, anchor: number): number | null {
  return fireStepper(when, anchor)(after)
}

export function missedSlot(when: ScheduleWhen, from: number, now: number, anchor: number): number | null {
  const slots = firesBetween(when, Math.max(from, now - CATCH_UP_WINDOW_MS), now, anchor, Infinity)
  return slots[slots.length - 1] ?? null
}

export function firesBetween(
  when: ScheduleWhen,
  from: number,
  until: number,
  anchor: number,
  max = FIRES_BETWEEN_MAX
): number[] {
  const step = fireStepper(when, anchor)
  const fires: number[] = []
  for (let at = step(from); at !== null && at <= until && fires.length < max; at = step(at)) fires.push(at)
  return fires
}

export function validateWhen(when: ScheduleWhen, now: number): string | null {
  if (when.kind === 'once') return when.at > now ? null : TIME_PASSED
  if (when.kind === 'every') return when.minutes >= MIN_INTERVAL_MIN ? null : TOO_OFTEN
  return validateCron(when.expr, now)
}

export function frequency(when: ScheduleWhen, now: number, anchor: number): FrequencyText {
  const next = firesBetween(when, now, Infinity, anchor, NEXT_FIRES_SHOWN)
  const perDay = firesPerDay(when, next[0], anchor)
  return { summary: describeWhen(when), next, ...(perDay > 1 ? { perDay } : {}) }
}

export function parseLoop(args: string): { minutes: number; roundedFrom?: number; prompt: string } | null {
  const text = args.trim()
  const token = LOOP_INTERVAL_TOKEN.exec(text)
  if (!token) return text && !LOOP_TRAILING_EVERY.test(text) ? { minutes: LOOP_DEFAULT_MIN, prompt: text } : null
  const interval = LOOP_INTERVAL.exec(token[1] ?? '')
  const asked = interval ? Number(interval[1]) * (LOOP_UNIT_MIN.get((interval[2] ?? '').toLowerCase()) ?? 0) : 0
  const prompt = text.slice(token[0].length).trim()
  if (asked === 0 || !prompt) return null
  return asked < MIN_INTERVAL_MIN ? { minutes: MIN_INTERVAL_MIN, roundedFrom: asked, prompt } : { minutes: asked, prompt }
}

export function biweeklyFrom(expr: string, now: number, weekStart: number): number | null {
  const first = cronStepper(expr)(now)
  if (first === null) return null
  const day = new Date(first)
  const back = (day.getDay() - weekStart + DAYS_PER_WEEK) % DAYS_PER_WEEK
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - back).getTime()
}

function fireStepper(when: ScheduleWhen, anchor: number): FireStepper {
  if (when.kind === 'once') return (after) => (when.at > after ? when.at : null)
  if (when.kind === 'every') return intervalStepper(when.minutes * MINUTE_MS, anchor)
  const step = cronStepper(when.expr)
  return when.kind === 'biweekly' ? evenWeeksStepper(step, when.from) : step
}

function cronStepper(expr: string): FireStepper {
  const cron = parseCron(expr)
  if (typeof cron === 'string') return () => null
  const next = (from: number): number | null => cron.nextRun(new Date(from))?.getTime() ?? null
  return (after) => {
    let at = next(after)
    while (at !== null && at <= after) at = next(at)
    return at
  }
}

function evenWeeksStepper(step: FireStepper, from: number): FireStepper {
  const onEvenWeek = (at: number): boolean => {
    const start = new Date(at)
    const days = Math.round((new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime() - from) / DAY_MS)
    return Math.floor(days / DAYS_PER_WEEK) % 2 === 0
  }
  return (after) => {
    let at = step(after)
    while (at !== null && !onEvenWeek(at)) at = step(at)
    return at
  }
}

function intervalStepper(stepMs: number, anchor: number): FireStepper {
  return (after) => {
    if (!(stepMs > 0)) return null
    if (after < anchor) return anchor
    return anchor + (Math.floor((after - anchor) / stepMs) + 1) * stepMs
  }
}

function parseCron(expr: string): Cron | string {
  try {
    return new Cron(expr, { legacyMode: true })
  } catch (error) {
    return `Can't read that schedule: ${error instanceof Error ? error.message.replace(/^CronPattern: /, '') : expr}`
  }
}

function validateCron(expr: string, now: number): string | null {
  if (expr.trim().split(/\s+/).length !== CRON_FIELD_COUNT) return CRON_SHAPE
  const cron = parseCron(expr)
  if (typeof cron === 'string') return cron
  const fires = cron.nextRuns(FLOOR_SCAN_FIRES, new Date(now)).map((d) => d.getTime())
  if (fires.length === 0) return NEVER_RUNS
  return shortestGap(fires) < MIN_INTERVAL_MIN * MINUTE_MS ? TOO_OFTEN : null
}

function shortestGap(fires: number[]): number {
  let gap = Infinity
  for (let i = 1; i < fires.length; i++) gap = Math.min(gap, (fires[i] ?? 0) - (fires[i - 1] ?? 0))
  return gap
}

function firesPerDay(when: ScheduleWhen, first: number | undefined, anchor: number): number {
  if (first === undefined) return 0
  return firesBetween(when, first - 1, first + DAY_MS - 1, anchor, FIRES_PER_DAY_MAX).length
}
