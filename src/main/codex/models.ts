// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { CODEX_DEFAULT_MODEL, codexModelId, codexWireModel, isCodexModel } from '@shared/codex'
import type { EffortLevel, ModelId, SupportedModel } from '@shared/protocol'
import type { Model } from './server/protocol/v2/Model'
import type { ModelListResponse } from './server/protocol/v2/ModelListResponse'
import type { RpcConnection } from './server/rpc'

export const FAST_TIER = 'priority'
const MODELS_PAGE = 100
const MAX_PAGES = 10
const EFFORT_LEVELS: ReadonlySet<string> = new Set<EffortLevel>(['low', 'medium', 'high', 'xhigh', 'max', 'ultra'])
const RETIRES_ON = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

interface CatalogFetch {
  generation: number
  models: Promise<Model[]>
}

export class CodexModelCatalog {
  private models: Model[] | undefined
  private fetch: CatalogFetch | undefined

  public constructor(private readonly listed: (models: SupportedModel[], visible: number) => void = () => undefined) {}

  public list(rpc: RpcConnection, generation: number): Promise<Model[]> {
    if (this.fetch?.generation === generation) return this.fetch.models
    const fetch: CatalogFetch = { generation, models: fetchCatalog(rpc) }
    this.fetch = fetch
    fetch.models.then(
      (list) => {
        if (this.fetch !== fetch) return
        this.models = list
        this.listed(toSupportedModels(list), visibleCount(list))
      },
      () => {
        if (this.fetch === fetch) this.fetch = undefined
      }
    )
    return fetch.models
  }

  public relist(rpc: RpcConnection, generation: number): Promise<number> {
    this.invalidate()
    return this.list(rpc, generation).then(visibleCount)
  }

  public cached(): Model[] | undefined {
    return this.models
  }

  public invalidate(): void {
    this.models = undefined
    this.fetch = undefined
  }

  public effortsFor(model: ModelId): string[] | undefined {
    return this.entryFor(model)?.supportedReasoningEfforts.map((option) => option.reasoningEffort)
  }

  public supportsFast(model: ModelId): boolean {
    const entry = this.entryFor(model)
    return !!entry && offersFast(entry)
  }

  public wireSlugFor(model: ModelId): string | undefined {
    if (!this.models || !isCodexModel(model)) return undefined
    return this.entryFor(model)?.model ?? codexWireModel(model)
  }

  public unlisted(model: ModelId): boolean {
    return !!this.models && isCodexModel(model) && codexWireModel(model) !== undefined && !this.entryFor(model)
  }

  public defaultName(): string | undefined {
    const preferred = this.models?.find((m) => m.isDefault)
    return preferred && houseName(preferred.displayName)
  }

  private entryFor(model: ModelId): Model | undefined {
    if (!this.models || !isCodexModel(model)) return undefined
    const slug = codexWireModel(model)
    if (slug === undefined) return this.models.find((m) => m.isDefault)
    return this.models.find((m) => m.model === slug) ?? this.models.find((m) => m.id === slug)
  }
}

const visibleCount = (models: Model[]): number => models.filter((m) => !m.hidden).length

export function toSupportedModels(models: Model[]): SupportedModel[] {
  const visible = models.filter((m) => !m.hidden)
  if (!visible.length) return []
  const preferred = models.find((m) => m.isDefault)
  const current = preferred ? generation(preferred.model) : undefined
  const defaultFirst = [...visible.filter((m) => m.isDefault), ...visible.filter((m) => !m.isDefault)]
  return [defaultEntry(preferred), ...defaultFirst.map((m) => supportedModel(m, current))]
}

function defaultEntry(preferred: Model | undefined): SupportedModel {
  const entry: SupportedModel = { value: CODEX_DEFAULT_MODEL, displayName: 'Default', description: 'Codex default', supportsEffort: true }
  if (!preferred) return entry
  return {
    ...entry,
    resolvedModel: codexModelId(preferred.model),
    description: `${houseName(preferred.displayName)} · Codex default`,
    supportedEffortLevels: effortLevels(preferred),
    ...(offersFast(preferred) ? { supportsFastMode: true } : {})
  }
}

export const houseName = (name: string): string => name.replace(/^(GPT-[\d.]+)-(?=[A-Z])/, '$1 ')

const offersFast = (m: Model): boolean => m.serviceTiers.some((t) => t.id === FAST_TIER)

function supportedModel(m: Model, currentGeneration: number | undefined): SupportedModel {
  const older = isOlder(m, currentGeneration)
  return {
    value: codexModelId(m.model),
    displayName: houseName(m.displayName),
    description: m.description + retirementSuffix(m),
    supportsEffort: true,
    supportedEffortLevels: effortLevels(m),
    ...(offersFast(m) ? { supportsFastMode: true } : {}),
    ...(older ? { older } : {})
  }
}

function effortLevels(m: Model): EffortLevel[] {
  return m.supportedReasoningEfforts.map((option) => option.reasoningEffort).filter(isEffortLevel)
}

function isOlder(m: Model, currentGeneration: number | undefined): boolean {
  if (m.upgrade !== null) return true
  const own = generation(m.model)
  return currentGeneration !== undefined && own !== undefined && own < currentGeneration
}

function retirementSuffix(m: Model): string {
  const retirementAt = m.upgradeInfo?.retirementAt ?? null
  if (m.upgrade === null || retirementAt === null) return ''
  return ` (retires ${RETIRES_ON.format(new Date(retirementAt * 1000))})`
}

function generation(slug: string): number | undefined {
  const major = /^gpt-(\d+)/i.exec(slug)?.[1]
  return major === undefined ? undefined : Number(major)
}

function isEffortLevel(effort: string): effort is EffortLevel {
  return EFFORT_LEVELS.has(effort)
}

async function fetchCatalog(rpc: RpcConnection): Promise<Model[]> {
  const models: Model[] = []
  let cursor: string | null = null
  for (let page = 0; page < MAX_PAGES; page++) {
    const response: ModelListResponse = await rpc.request('model/list', {
      includeHidden: false,
      limit: MODELS_PAGE,
      ...(cursor !== null ? { cursor } : {})
    })
    models.push(...response.data)
    cursor = response.nextCursor
    if (cursor === null) break
  }
  return models
}
