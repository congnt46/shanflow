// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { PlanUsage, PlanUsageSample } from '@shared/protocol'

export function usePlanUsage(): { plan: PlanUsage | null; history: PlanUsageSample[]; ready: boolean } {
  const [plan, setPlan] = useState<PlanUsage | null>(null)
  const [history, setHistory] = useState<PlanUsageSample[]>([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let disposed = false
    void (async () => {
      try {
        const reading = await window.api.getPlanUsage()
        if (disposed) return
        setPlan(reading)
        setReady(true)
        if (!reading) return
        const samples = await window.api.getPlanUsageHistory()
        if (!disposed) setHistory(samples)
      } catch {
        if (!disposed) setReady(true)
      }
    })()
    return () => {
      disposed = true
    }
  }, [])

  return { plan, history, ready }
}
