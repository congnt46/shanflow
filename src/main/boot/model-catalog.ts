// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SupportedModel } from '@shared/protocol'
import { externalEngines, type Ports } from '../ports'
import type { HandlerContext } from '../ipc/handler-context'

export interface CatalogReads {
  claude(): Promise<SupportedModel[]>
  recheckClaude(): Promise<SupportedModel[]>
  providers(): SupportedModel[]
}

export function modelCatalog(
  ports: Ports,
  read: CatalogReads
): Pick<HandlerContext, 'supportedModels' | 'recheckClaudeModels' | 'claudeAuth'> {
  const supportedModels = async (claudeModels: Promise<SupportedModel[]>): Promise<SupportedModel[]> => {
    const others = externalEngines(ports).map((e) => e.modelEntries().catch(() => []))
    const [claude, ...rest] = await Promise.all([claudeModels, ...others])
    return [...claude, ...read.providers(), ...rest.flat()]
  }
  return {
    supportedModels: () => supportedModels(read.claude()),
    recheckClaudeModels: () => supportedModels(read.recheckClaude()),
    claudeAuth: () => read.claude().then(() => (ports.agent.claudeLogin ? ports.agent.claudeLogin() : 'unread'))
  }
}
