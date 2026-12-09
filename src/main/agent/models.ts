// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { query, type AccountInfo, type ModelInfo, type Query } from '@anthropic-ai/claude-agent-sdk'
import {
  modelVersion,
  type ClaudeAccount,
  type ClaudeAuthWithoutConnectors,
  type ClaudeLogin,
  type ModelId,
  type SupportedModel
} from '@shared/protocol'
import { resolveClaudeBinary, sdkSpawnEnv } from './env'
import { withCuratedLegacy } from './curated-legacy'
import type { PlanUsageMemory, SdkUsageResponse } from './plan-usage'
import { dropProbe, loadProbe, saveProbe } from './saved-probe'
import { logger } from '../platform/logger'

const log = logger('agent/models')

const PROBE_TIMEOUT_MS = 10_000

let cache: SupportedModel[] | null = null
let cachedAt = 0
export const CATALOG_TTL_MS = 24 * 60 * 60 * 1000
let savedPath: string | undefined
let inflight: Promise<SupportedModel[]> | null = null

function toSupported(m: ModelInfo): SupportedModel {
  const displayVersion = modelVersion(m.description)
  return {
    value: m.value,
    ...(m.resolvedModel !== undefined ? { resolvedModel: m.resolvedModel } : {}),
    displayName: m.displayName,
    description: m.description,
    ...(displayVersion !== undefined ? { displayVersion } : {}),
    ...(m.supportsEffort !== undefined ? { supportsEffort: m.supportsEffort } : {}),
    ...(m.supportedEffortLevels !== undefined ? { supportedEffortLevels: m.supportedEffortLevels } : {}),
    ...(m.supportsAdaptiveThinking !== undefined ? { supportsAdaptiveThinking: m.supportsAdaptiveThinking } : {}),
    ...(m.supportsFastMode !== undefined ? { supportsFastMode: m.supportsFastMode } : {}),
    ...(m.supportsAutoMode !== undefined ? { supportsAutoMode: m.supportsAutoMode } : {})
  }
}

export function resolveModelAlias(alias: string): string | undefined {
  return cache?.find((m) => m.value === alias)?.resolvedModel
}

export function isSupportedModel(value: ModelId): boolean {
  return !cache?.length || cache.some((m) => m.value === value)
}

async function subscriptionType(handle: Query, planUsage: PlanUsageMemory): Promise<string | null> {
  try {
    const askedAt = Date.now()
    const res = (await handle.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({
      skipBehaviors: true
    })) as SdkUsageResponse
    const perModel = planUsage.read(res, askedAt)?.modelScoped?.map((m) => m.label)
    log.info(`plan usage at catalog probe: per-model weekly ${perModel?.join(', ') || 'none'}`)
    return res.subscription_type ?? null
  } catch (e) {
    log.warn(`subscription_type read failed (curated tier stays 200k): ${e instanceof Error ? e.message : e}`)
    return null
  }
}

let authRead = false
let authWithoutConnectors: ClaudeAuthWithoutConnectors | undefined
let claude: ClaudeAccount = {}

export function authWithoutConnectorsOf({ apiProvider, apiKeySource }: AccountInfo): ClaudeAuthWithoutConnectors | undefined {
  if (apiProvider && apiProvider !== 'firstParty')
    return apiProvider === 'bedrock' || apiProvider === 'vertex' ? apiProvider : 'cloud'
  return apiKeySource && apiKeySource !== 'none' ? 'api-key' : undefined
}

async function readAuth(handle: Query): Promise<void> {
  try {
    const info = await handle.accountInfo()
    authWithoutConnectors = authWithoutConnectorsOf(info)
    authRead = true
    if (info.email) claude = { ...claude, email: info.email }
    if (info.subscriptionType?.startsWith('Claude ')) claude = { ...claude, planName: info.subscriptionType }
  } catch (e) {
    log.warn(`accountInfo read failed: ${e instanceof Error ? e.message : e}`)
  }
}

export function claudeAuthWithoutConnectors(): ClaudeAuthWithoutConnectors | undefined {
  return authWithoutConnectors
}

export function claudeAiSignedIn(): boolean {
  return authRead && authWithoutConnectors === undefined
}

export function claudeLogin(): ClaudeLogin {
  return authRead ? (authWithoutConnectors ?? null) : 'unread'
}

async function initFacts(handle: Query): Promise<Pick<ClaudeAccount, 'version' | 'outputStyles'>> {
  try {
    const r = await handle.initializationResult()
    return { ...(r.claude_code_version ? { version: r.claude_code_version } : {}), outputStyles: r.available_output_styles }
  } catch {
    return {}
  }
}

export function forgetClaudeAccount(): void {
  cache = null
  authRead = false
  authWithoutConnectors = undefined
  claude = {}
  if (savedPath) dropProbe(savedPath)
}

export function keepClaudeProbeAt(path: string): void {
  savedPath = path
  const saved = loadProbe(path)
  if (!saved) return
  cache = saved.models
  cachedAt = saved.savedAt
  authRead = true
  authWithoutConnectors = saved.login ?? undefined
  claude = saved.account
}

export function refreshClaudeCatalog(cwd: string, planUsage: PlanUsageMemory): Promise<SupportedModel[]> {
  inflight ??= probeSupportedModels(cwd, planUsage).finally(() => (inflight = null))
  return inflight
}

export function claudeAccount(): ClaudeAccount {
  return { ...claude, ...(authWithoutConnectors ? { auth: authWithoutConnectors } : {}) }
}

export function getSupportedModels(cwd: string, planUsage: PlanUsageMemory): Promise<SupportedModel[]> {
  return cache && authRead ? Promise.resolve(cache) : refreshClaudeCatalog(cwd, planUsage)
}

export function refreshStaleClaudeCatalog(cwd: string, planUsage: PlanUsageMemory): void {
  if (Date.now() - cachedAt >= CATALOG_TTL_MS) void refreshClaudeCatalog(cwd, planUsage)
}

async function probeSupportedModels(cwd: string, planUsage: PlanUsageMemory): Promise<SupportedModel[]> {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), PROBE_TIMEOUT_MS)
  try {
    const handle = query({
      prompt: 'noop',
      options: {
        cwd,
        model: 'haiku',
        thinking: { type: 'disabled' },
        persistSession: false,
        abortController: abort,
        pathToClaudeCodeExecutable: resolveClaudeBinary(),
        strictMcpConfig: true,
        env: sdkSpawnEnv(undefined, 'models')
      }
    })
    const models = await handle.supportedModels()
    const plan = await subscriptionType(handle, planUsage)
    await readAuth(handle)
    claude = { ...claude, ...(plan ? { plan } : {}), ...(await initFacts(handle)) }
    cache = withCuratedLegacy(models.map(toSupported), plan)
    cachedAt = Date.now()
    if (savedPath && authRead)
      saveProbe(savedPath, { savedAt: cachedAt, models: cache, login: authWithoutConnectors ?? null, account: claude })
    log.info(`supportedModels: ${cache.length}, plan=${plan ?? 'none'} (${cache.map((m) => m.value).join(', ')})`)
    return cache
  } catch (e) {
    log.warn(`supportedModels probe failed (renderer keeps fallback): ${e instanceof Error ? e.message : e}`)
    return cache ?? []
  } finally {
    clearTimeout(timer)
    abort.abort()
  }
}
