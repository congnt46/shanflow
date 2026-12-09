// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { EngineLimits, ExternalEngine } from '@shared/protocol'
import { useStore } from '../../store'
import { nextResetAt } from './limit-rows'

const MAX_DELAY_MS = 2 ** 31 - 1
const RESET_SLACK_MS = 1000

export function useEngineLimits(
  engine: ExternalEngine,
  open: boolean
): { limits: EngineLimits | null | undefined; now: number } {
  const limits = useStore((s) => s.engineLimits[engine])
  const loadEngineLimits = useStore((s) => s.loadEngineLimits)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    if (!open) return
    setNow(Date.now())
    void loadEngineLimits(engine)
  }, [engine, open, loadEngineLimits])

  useEffect(() => setNow(Date.now()), [limits])

  const resetAt = nextResetAt(limits, now)
  useEffect(() => {
    if (!open || resetAt === undefined) return
    const delay = Math.min(MAX_DELAY_MS, resetAt - Date.now() + RESET_SLACK_MS)
    const timer = setTimeout(() => {
      setNow(Date.now())
      void loadEngineLimits(engine)
    }, delay)
    return () => clearTimeout(timer)
  }, [resetAt, engine, open, loadEngineLimits])

  return { limits, now }
}
