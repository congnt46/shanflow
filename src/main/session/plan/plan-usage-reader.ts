// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PlanUsage, PlanUsageBucket, PlanUsageSample } from '@shared/protocol'
import type { AgentRun } from '../../ports'
import type { CachedPlanUsage, PlanUsageCacheStore } from '../../ports/plan-usage-cache-store'
import { logger } from '../../platform/logger'

const slog = logger('plan-usage')

const PLAN_USAGE_TTL_MS = 15_000
const PLAN_USAGE_NULL_TTL_MS = 3_000
const HISTORY_MIN_SPACING_MS = 20 * 60_000
const HISTORY_RETENTION_MS = 8 * 86_400_000

export class PlanUsageReader {
  private cache: { at: number; data: PlanUsage | null; live: boolean } | null = null
  private lastSaved: string | undefined

  constructor(
    private readonly allRuns: () => AgentRun[],
    private readonly snapshot?: PlanUsageCacheStore
  ) {}

  async read(): Promise<PlanUsage | null> {
    if (this.cache) {
      const ttl = this.cache.live ? PLAN_USAGE_TTL_MS : PLAN_USAGE_NULL_TTL_MS
      if (Date.now() - this.cache.at < ttl) return this.cache.data
    }
    const live = await this.readOnce()
    if (live) {
      this.persist(live)
      this.cache = { at: Date.now(), data: live, live: true }
      return live
    }
    const data = this.readSnapshot()
    this.cache = { at: Date.now(), data, live: false }
    return data
  }

  public remember(usage: PlanUsage): void {
    this.persist(usage)
    this.cache = { at: Date.now(), data: usage, live: true }
  }

  public saved(): PlanUsage | null {
    return this.readSnapshot()
  }

  public history(): PlanUsageSample[] {
    return this.snapshot?.getHistory() ?? []
  }

  private persist(usage: PlanUsage): void {
    if (!this.snapshot) return
    const key = JSON.stringify(usage)
    if (key === this.lastSaved) return
    this.lastSaved = key
    this.snapshot.save({ usage, at: Date.now() })
    this.recordWeeklySample(usage.sevenDay)
  }

  private recordWeeklySample(weekly: PlanUsageBucket | null): void {
    if (!this.snapshot || !weekly) return
    const now = Date.now()
    const kept = this.snapshot.getHistory().filter((s) => s.at > now - HISTORY_RETENTION_MS)
    const last = kept[kept.length - 1]
    const isNews =
      !last ||
      last.utilization !== weekly.utilization ||
      last.resetsAt !== weekly.resetsAt ||
      now - last.at >= HISTORY_MIN_SPACING_MS
    if (isNews) kept.push({ at: now, utilization: weekly.utilization, resetsAt: weekly.resetsAt })
    this.snapshot.saveHistory(kept)
  }

  private async readOnce(): Promise<PlanUsage | null> {
    const runs = [...this.allRuns()].sort((a, b) => (b.apiActiveAt?.() ?? 0) - (a.apiActiveAt?.() ?? 0))
    for (const run of runs) {
      if (!run.planUsage) continue
      try {
        return await run.planUsage()
      } catch (e) {
        slog.warn(`plan usage read failed: ${e instanceof Error ? e.message : e}`)
        return null
      }
    }
    return null
  }

  private readSnapshot(): PlanUsage | null {
    const cached: CachedPlanUsage | undefined = this.snapshot?.get()
    if (!cached) return null
    const now = Date.now()
    const fresh = (b: PlanUsageBucket | null): PlanUsageBucket | null =>
      b && Date.parse(b.resetsAt) > now ? b : null
    const modelScoped = (cached.usage.modelScoped ?? []).filter((m) => fresh(m))
    const usage: PlanUsage = {
      fiveHour: fresh(cached.usage.fiveHour),
      sevenDay: fresh(cached.usage.sevenDay),
      sevenDayOpus: fresh(cached.usage.sevenDayOpus),
      sevenDaySonnet: fresh(cached.usage.sevenDaySonnet),
      ...(modelScoped.length > 0 && { modelScoped })
    }
    const any = usage.fiveHour || usage.sevenDay || usage.sevenDayOpus || usage.sevenDaySonnet
    return any || usage.modelScoped ? usage : null
  }
}
