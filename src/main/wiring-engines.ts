// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app, net } from 'electron'
import { join } from 'node:path'
import type { AgentTurns, AppToolHost, Ports, TranscriptStore } from './ports'
import type { Stores } from './store/store'
import {
  startTurn,
  reviveRun,
  openAsideFork,
  seedCarriedSession,
  ClaudePlugins,
  claudeCrossAgents,
  type PlanUsageMemory
} from './agent-adapter'
import {
  codexClientName,
  CodexDownloads,
  CodexEngine,
  CodexEngineMcpRoster,
  CodexMcpSignIn,
  CodexPalette,
  CodexPlugins,
  CodexSessionImport,
  codexLoginStamp
} from './codex-adapter'
import { AntigravityEngine } from './antigravity-adapter'
import { codexTurnWorkStore } from './codex-turn-work'
import { routeStartTurn, claudeOnlyRevive, claudeOnlyAsideFork } from './engine/turn-hinge'
import { EngineTranscripts } from './engine/engine-transcripts'
import { EngineSubAgents } from './engine/engine-subagents'
import { CarryRouter } from './engine/carry-router'
import { recordSubAgentMessage, getSubAgentRuns, getSubAgentMeta, deleteSubAgentRuns } from './subagents'
import { getInterruptedPartials } from './interrupted'
import { getAnsweredQuestions } from './answered-questions'
import { electronUrlOpener } from './platform/external-url-opener'

export interface EngineWiringDeps {
  stores: Stores
  appTools: AppToolHost
  claudeTranscripts: TranscriptStore
  planUsage: PlanUsageMemory
  resolveEnv: () => Promise<NodeJS.ProcessEnv>
}

export type EnginePorts = Pick<
  Ports,
  | 'transcripts'
  | 'subagents'
  | 'carry'
  | 'codexEngine'
  | 'antigravityEngine'
  | 'crossAgents'
  | 'usageTurns'
  | 'mcpRosters'
  | 'enginePalette'
  | 'enginePlugins'
>

export function wireEngines(deps: EngineWiringDeps): { turns: AgentTurns; ports: EnginePorts } {
  const { stores, appTools, claudeTranscripts } = deps
  const claudeRuns = { planUsage: deps.planUsage }
  const codex = new CodexEngine({
    clientInfo: { name: codexClientName(!app.isPackaged), title: app.getName(), version: app.getVersion() },
    remoteIntent: {
      get: () => stores.settings.getSettings().codexRemoteControl === true,
      set: (on) => void stores.settings.saveSettings({ codexRemoteControl: on })
    },
    interruptedPartials: getInterruptedPartials,
    answeredQuestions: getAnsweredQuestions,
    binarySetting: () => stores.settings.getSettings().codexBinaryPath,
    loginStamp: codexLoginStamp,
    downloads: new CodexDownloads({ root: join(app.getPath('userData'), 'codex-engine'), fetch: (url, init) => net.fetch(url, init) }),
    modelsFile: join(app.getPath('userData'), 'codex-engine', 'models.json'),
    turnWork: codexTurnWorkStore,
    limitHistory: stores.engineLimitHistory,
    appTools,
    guidedThreads: stores.guidedCodexThreads
  })
  const agyEnv: NodeJS.ProcessEnv = { ...process.env }
  void deps.resolveEnv().then((env) => Object.assign(agyEnv, env))
  const agy = new AntigravityEngine({
    userData: app.getPath('userData'),
    packaged: app.isPackaged,
    appVersion: app.getVersion(),
    env: agyEnv,
    appTools,
    answeredQuestions: getAnsweredQuestions
  })
  const turns: AgentTurns = {
    startTurn: routeStartTurn((p) => startTurn(p, claudeRuns), codex.startTurn.bind(codex), { antigravity: agy.startTurn.bind(agy) }),
    reviveRun: claudeOnlyRevive((p) => reviveRun(p, claudeRuns)),
    openAsideFork: claudeOnlyAsideFork(openAsideFork)
  }
  const transcripts = new EngineTranscripts(claudeTranscripts, codex.transcripts, { antigravity: agy.transcripts })
  const ports: EnginePorts = {
    transcripts,
    subagents: new EngineSubAgents(
      { record: recordSubAgentMessage, getRuns: getSubAgentRuns, getMeta: getSubAgentMeta, delete: deleteSubAgentRuns },
      codex.transcripts
    ),
    carry: new CarryRouter({
      history: transcripts,
      claude: claudeTranscripts,
      codex: new CodexSessionImport(() => codex.rpc()),
      seedClaude: seedCarriedSession,
      external: (e) => ({ codex: ports.codexEngine, antigravity: ports.antigravityEngine })[e]
    }),
    codexEngine: codex,
    antigravityEngine: agy,
    crossAgents: { claude: claudeCrossAgents, codex, antigravity: agy },
    usageTurns: { codex: codexTurnWorkStore, antigravity: agy.records },
    mcpRosters: {
      codex: new CodexEngineMcpRoster(
        codex.mcp,
        new CodexMcpSignIn({ rpc: () => codex.rpc(), opener: electronUrlOpener, refreshApps: () => codex.mcp.refreshApps() })
      )
    },
    enginePalette: { codex: new CodexPalette(() => codex.rpc()), antigravity: agy.palette },
    enginePlugins: {
      claude: new ClaudePlugins(),
      codex: new CodexPlugins(() => codex.rpc(), () => codex.mcp.heldApps()),
      antigravity: agy.plugins
    }
  }
  return { turns, ports }
}
