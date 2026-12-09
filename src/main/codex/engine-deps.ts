// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AppToolHost } from '../ports'
import type { GuidedThreads } from './adopted-threads'
import type { GroupSignal, ProcessTable } from './command-reaper'
import type { CodexDownloads } from './download/installer'
import type { LaunchOverrides } from './env'
import type { RunFeatures } from './features'
import type { CodexSidecars } from './history'
import type { LimitHistoryStore } from './limit-history'
import type { RemoteIntentStore } from './remote-control'
import type { TurnWorkStore } from './m3-seams'
import type { WireTap } from './server/rpc'
import type { ClientIdentity, CodexLaunchSpec, SpawnedServer } from './server/supervisor'

export interface CodexEngineDeps {
  clientInfo: ClientIdentity
  interruptedPartials: (agentSessionId: string) => Record<string, string>
  answeredQuestions?: CodexSidecars['answeredQuestions']
  binarySetting?: (() => string | undefined) | undefined
  loginStamp?: (() => string) | undefined
  turnWork?: TurnWorkStore | undefined
  limitHistory?: LimitHistoryStore | undefined
  appTools?: AppToolHost | undefined
  guidedThreads?: GuidedThreads | undefined
  launch?: LaunchOverrides | undefined
  remoteIntent?: RemoteIntentStore | undefined
  modelsFile?: string | undefined
  downloads?: CodexDownloads | undefined
  processTable?: ProcessTable | undefined
  wireTap?: WireTap | undefined
  spawn?: ((spec: CodexLaunchSpec) => SpawnedServer) | undefined
  resolveLaunch?: (() => Promise<CodexLaunchSpec>) | undefined
  signalGroup?: GroupSignal | undefined
  features?: RunFeatures | undefined
}
