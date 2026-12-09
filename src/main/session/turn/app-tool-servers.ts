// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ComputerCardFacts, Session } from '@shared/protocol'
import { sessionEngine } from '@shared/codex'
import { ENGINES } from '@shared/engines'
import type { AppToolServer, Ports } from '../../ports'
import { BROWSER_SERVER, COMPUTER_SERVER, TERMINAL_SERVER } from '../../app-mcp-names'
import { browserToolServer, type BrowserToolDeps } from '../../browser/tools'
import { clip } from '../../browser/errors'
import { terminalHome } from '../../terminal/terminal-home'
import { terminalToolServer, type TerminalToolDeps } from '../../terminal/tools'
import { ComputerUse, type ComputerAsk, type ComputerUseDeps } from '../../computer/computer-use'
import { computerToolServer } from '../../computer/tools'
import { diagramToolServer } from '../../app-mcp/diagram-server'
import { crossSessionServer } from '../messaging/cross-session-tools'
import { crossAgentToolServer } from '../cross-agent/cross-agent-tool'
import { readReplyToolServer } from '../lineage/read-reply-tool'
import type { CrossAgents } from '../cross-agent/cross-agents'
import { ScheduleCoreRef } from '../schedule/schedule-core'
import { scheduleToolServer } from '../schedule/schedule-tools'
import { codeReviewToolServer } from './code-review-tool'
import { nextStepToolServer } from './next-step-tool'
import { planToolServer } from './plan-tool'
import type { TurnConfigResolver } from './turn-config'

const NO_RECORDS = { list: () => [] }
import type { TurnGates, TurnSeams } from './turn-seams'

const CARD_URL_CHARS = 1000

type SessionOf = (sessionId: string) => Session | undefined

export function appToolServers(
  seams: Pick<TurnSeams, 'messaging' | 'gates' | 'schedules'> & Partial<Pick<TurnSeams, 'emit' | 'events' | 'stopTurn'>>,
  ports: Pick<Ports, 'browser' | 'terminals' | 'bashRules' | 'sessionStore' | 'projectStore' | 'transcripts' | 'nestRecords'> &
    Partial<Pick<Ports, 'diagramValidator' | 'computer' | 'computerHost' | 'settings' | 'usage'>>,
  config: Pick<TurnConfigResolver, 'effectiveOptions'>,
  crossAgents?: Pick<CrossAgents, 'start'>
): AppToolServer[] {
  const schedules = scheduleToolServer({
    core: seams.schedules ?? new ScheduleCoreRef(),
    gate: { open: (...args) => seams.gates.schedules.open(...args) },
    note: (sessionId, note) => seams.gates.note(sessionId, note),
    sessions: ports.sessionStore,
    projects: ports.projectStore,
    config
  })
  const replies = readReplyToolServer({ sessions: ports.sessionStore, transcripts: ports.transcripts, records: ports.nestRecords ?? NO_RECORDS })
  const own = [schedules, nextStepToolServer(), planToolServer(), ...(crossAgents ? [crossAgentToolServer(crossAgents)] : []), replies, codeReviewToolServer()]
  const bus = own.reduce(
    joinServers,
    crossSessionServer(seams.messaging)
  )
  const session: SessionOf = (id) => ports.sessionStore.getSession(id)
  const modeOf = (id: string) => {
    const s = session(id)
    return s && config.effectiveOptions(s).permissionMode
  }
  const engineOf = (id: string) => {
    const s = session(id)
    return s ? sessionEngine(s) : 'claude'
  }
  const browser =
    ports.browser &&
    browserToolServer(ports.browser, {
      engineOf,
      modeOf,
      askSite: siteCard(seams.gates, session),
      askScript: scriptCard(seams.gates, session),
      askUpload: uploadCard(seams.gates, session)
    })
  const terminals =
    ports.terminals &&
    terminalToolServer(ports.terminals, {
      modeOf,
      projectOf: (id) => session(id)?.projectPath,
      rootOf: (id) => terminalHome(ports.sessionStore, id)?.cwd,
      askTerminal: terminalCard(seams.gates, session),
      rules: ports.bashRules
    })
  if (terminals && process.env.E2E_HEADLESS === '1') (globalThis as { __e2eTerminalTools?: AppToolServer }).__e2eTerminalTools = terminals
  const diagram = ports.diagramValidator && diagramToolServer(ports.diagramValidator)
  const computer = computerServer(seams, ports, { titleOf: (id) => session(id)?.title ?? 'another conversation', engineOf, modeOf })
  return [bus, ...(browser ? [browser] : []), ...(terminals ? [terminals] : []), ...(diagram ? [diagram] : []), ...(computer ? [computer] : [])]
}

function computerServer(
  seams: Parameters<typeof appToolServers>[0],
  ports: Parameters<typeof appToolServers>[1],
  sessions: ComputerUseDeps['sessions']
): AppToolServer | undefined {
  const { computer, computerHost, settings } = ports
  const { emit, events, stopTurn } = seams
  if (!computer || !computerHost || !settings || !emit || !events || !stopTurn) return undefined
  const use = new ComputerUse({
    desktop: computer,
    host: computerHost,
    settings,
    sessions,
    ask: computerCard(seams.gates, (id) => ports.sessionStore.getSession(id)),
    stopTurn: (id) => void stopTurn(id),
    emit,
    usage: ports.usage
  })
  events.on('turnEnded', (id) => use.release(id))
  events.on('stopRequested', (id) => use.release(id))
  events.on('sessionStatus', (id, status) => {
    if (status === 'idle' || status === 'stopped' || status === 'error') use.release(id)
  })
  events.on('runDetached', (id) => use.forget(id))
  return computerToolServer(use)
}

function joinServers(first: AppToolServer, second: AppToolServer): AppToolServer {
  const owned = new Set(second.tools.map((t) => t.name))
  return {
    ...first,
    tools: [...first.tools, ...second.tools],
    call: (origin, tool, args, signal) => (owned.has(tool) ? second : first).call(origin, tool, args, signal)
  }
}

function siteCard(gates: TurnGates, sessionOf: SessionOf): BrowserToolDeps['askSite'] {
  return async (sessionId, ask, signal) => {
    const session = sessionOf(sessionId)
    const outcome = await gates.requestPermission(sessionId, session?.projectPath ?? '', {
      toolName: `mcp__${BROWSER_SERVER}__${ask.tool}`,
      input: { url: ask.url },
      signal: turnEnded(signal),
      approval: {
        approvalKind: 'browserSite',
        summary: ask.host,
        detail: clip(ask.url, CARD_URL_CHARS)
      }
    })
    if (outcome.decision !== 'allow') return 'deny'
    return outcome.scope === 'turn' || outcome.scope === 'session' ? outcome.scope : 'once'
  }
}

function scriptCard(gates: TurnGates, sessionOf: SessionOf): BrowserToolDeps['askScript'] {
  return async (sessionId, ask, signal) => {
    const outcome = await gates.requestPermission(sessionId, sessionOf(sessionId)?.projectPath ?? '', {
      toolName: `mcp__${BROWSER_SERVER}__javascript_tool`,
      input: { text: ask.code },
      signal: turnEnded(signal),
      approval: { approvalKind: 'browserScript', summary: ask.host, detail: ask.code }
    })
    return outcome.decision === 'allow' ? 'once' : 'deny'
  }
}

function uploadCard(gates: TurnGates, sessionOf: SessionOf): BrowserToolDeps['askUpload'] {
  return async (sessionId, ask, signal) => {
    const outcome = await gates.requestPermission(sessionId, sessionOf(sessionId)?.projectPath ?? '', {
      toolName: `mcp__${BROWSER_SERVER}__file_upload`,
      input: { paths: [...ask.paths] },
      signal: turnEnded(signal),
      approval: { approvalKind: 'browserUpload', summary: ask.host, detail: ask.paths.join('\n') }
    })
    return outcome.decision === 'allow' ? 'once' : 'deny'
  }
}

function terminalCard(gates: TurnGates, sessionOf: SessionOf): TerminalToolDeps['askTerminal'] {
  return async (sessionId, ask, signal) => {
    const outcome = await gates.requestPermission(sessionId, sessionOf(sessionId)?.projectPath ?? '', {
      toolName: `mcp__${TERMINAL_SERVER}__${ask.tool}`,
      input: ask.input,
      signal: turnEnded(signal),
      approval: {
        approvalKind: 'terminal',
        summary: ask.summary,
        detail: ask.detail,
        ...(ask.reason ? { reason: ask.reason } : {})
      }
    })
    return outcome.decision === 'allow' ? 'once' : 'deny'
  }
}

function computerCard(gates: TurnGates, sessionOf: SessionOf): ComputerUseDeps['ask'] {
  return async (sessionId, ask, signal) => {
    const outcome = await gates.requestPermission(sessionId, sessionOf(sessionId)?.projectPath ?? '', {
      toolName: `mcp__${COMPUTER_SERVER}__${ask.tool}`,
      input: ask.kind === 'computerApps' ? { apps: ask.apps.map((a) => a.name) } : {},
      signal: turnEnded(signal),
      approval: { approvalKind: ask.kind, ...computerFacts(ask), canTurn: false, canSession: ask.kind !== 'computerAccess' }
    })
    if (outcome.turnedOff) return 'turn-off'
    return outcome.decision === 'allow' ? 'allow' : 'deny'
  }
}

function computerFacts(ask: ComputerAsk): { summary: string; detail: string; computer: ComputerCardFacts } {
  switch (ask.kind) {
    case 'computerEnable':
      return { summary: ENGINES[ask.engine].name, detail: '', computer: {} }
    case 'computerAccess':
      return { summary: ask.missing.join(', '), detail: '', computer: { missing: ask.missing } }
    case 'computerApps':
      return { summary: ask.apps.map((a) => a.name).join(', '), detail: ask.apps.map((a) => a.id).join('\n'), computer: { apps: ask.apps } }
  }
}

function turnEnded(signal: AbortSignal): AbortSignal {
  const ended = new AbortController()
  if (signal.aborted) ended.abort('turn-ended')
  else signal.addEventListener('abort', () => ended.abort('turn-ended'), { once: true })
  return ended.signal
}
