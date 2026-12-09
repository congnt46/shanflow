// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { asideImages, type AsideQuestion } from '@shared/protocol'
import { logger } from '../../platform/logger'
import type { AsideAnswer, AsideStream, EngineAsideSource } from '../../ports'
import { ASIDE_SIDE_BOUNDARY, cleanAside } from '../../prompts/aside'
import type { AgyProfile } from './agy-profile'
import { withCapabilities } from './agy-profile'
import { AsideTurn } from './aside-turn'
import { AcpOneShots, type OneShot, type OneShotDeps } from './one-shots'
import { PhaseClock } from './phase-clock'
import type { AcpProcess } from './process'
import { promptBlocks } from './prompt'
import { openAcpSession, type OpenRequest, type SessionSettings } from './session-open'
import type { PromptResult } from './wire/types'

export interface AsideFacts {
  cwd: string
  dirs: string[]
  settings: SessionSettings
}

export interface AsideDeps extends OneShotDeps {
  profile: AgyProfile
  where: OpenRequest['where']
  facts(sessionId: string, source: EngineAsideSource): AsideFacts
  frame(thread: string): Promise<string | undefined>
}

interface AsideJob {
  sessionId: string
  facts: AsideFacts
  frame: string | undefined
  ask: AsideQuestion
  stream: AsideStream
  clock: PhaseClock
}

const log = logger('antigravity/acp-aside')

function asideContext(frame: string | undefined, ask: AsideQuestion): string | undefined {
  const exchanges = (ask.history ?? []).map((x) => `Q: ${x.question}\nA: ${x.response}`)
  const parts = [frame && `${frame}\n\n${ASIDE_SIDE_BOUNDARY}`, ask.ref ? `The side chat is about:\n${ask.ref}` : undefined, exchanges.length ? `Earlier in this side chat:\n${exchanges.join('\n\n')}` : undefined]
  return parts.filter(Boolean).join('\n\n') || undefined
}

export class AcpAsides {
  private readonly shots: AcpOneShots

  public constructor(private readonly deps: AsideDeps) {
    this.shots = new AcpOneShots(deps)
  }

  public get active(): boolean {
    return this.shots.active
  }

  public async ask(sessionId: string, source: EngineAsideSource, ask: AsideQuestion, stream: AsideStream): Promise<AsideAnswer | null> {
    if (stream.signal.aborted) return null
    const facts = this.deps.facts(sessionId, source)
    const clock = new PhaseClock('side chat', log)
    let shot: OneShot | undefined
    try {
      shot = this.shots.start(facts.cwd, stream.signal)
      const [frame, proc] = await Promise.all(['thread' in source ? this.deps.frame(source.thread) : undefined, shot.ready])
      clock.mark('agy up')
      if (stream.signal.aborted) return null
      return await this.answer(proc, { sessionId, facts, frame, ask, stream, clock })
    } catch (err) {
      if (!stream.signal.aborted) log.warn(`[${sessionId.slice(0, 8)}] side chat failed: ${err instanceof Error ? err.message : String(err)}`)
      return null
    } finally {
      clock.report(sessionId)
      shot?.close()
    }
  }

  public dispose(): Promise<void> {
    return this.shots.dispose()
  }

  private async answer(proc: AcpProcess, { sessionId, facts, frame, ask, stream, clock }: AsideJob): Promise<AsideAnswer | null> {
    const { conn } = proc
    const { deps } = this
    const profile = withCapabilities(deps.profile, conn.caps)
    const opened = await openAcpSession(conn, profile, undefined, { cwd: facts.cwd, dirs: facts.dirs, specs: [], where: deps.where, settings: facts.settings, mode: 'default' })
    clock.mark('session open')
    const turn = new AsideTurn([facts.cwd, ...facts.dirs], stream, profile.toolNames, deps.where.home)
    conn.onUpdate((_, update) => {
      if (update.sessionUpdate === 'agent_message_chunk') clock.mark('first word')
      turn.update(update)
    })
    conn.onRequest((req) => turn.request(req))
    const { blocks } = promptBlocks({ text: ask.question, images: asideImages(ask), carry: asideContext(frame, ask), takesImages: !!conn.caps.promptCapabilities?.image })
    const result = await conn.request<PromptResult>('session/prompt', { sessionId: opened.acpSessionId, prompt: blocks }, stream.signal)
    const tokens = result.usage?.totalTokens ?? 0
    if (tokens) stream.onTokens(tokens)
    const text = result.stopReason === 'end_turn' ? cleanAside(turn.answer) : null
    if (text !== null) return { text, tokens }
    const refused = turn.refused.length ? `; turned down: ${turn.refused.join(' · ')}` : ''
    if (!stream.signal.aborted) log.info(`[${sessionId.slice(0, 8)}] side chat ended ${result.stopReason} with no answer${refused}`)
    return null
  }
}
