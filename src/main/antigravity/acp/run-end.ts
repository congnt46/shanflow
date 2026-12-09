// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { AGY_SIGNED_OUT_MESSAGE, isAgyVerifyReply } from '@shared/antigravity'
import { AcpRpcError, ACP_LOCAL } from './wire/rpc-error'
import { ACP_ERROR, type StopReason, type Usage as AcpUsage } from './wire/types'
import { knownFailure, stoppedCopy, type AgyTurnEnd, type FailureCopy } from '../errors'
import type { Usage } from '../step-types'

const other = (message: string): FailureCopy => ({ failure: 'other', message })

const LIMIT_COPY: Partial<Record<StopReason, string>> = {
  max_tokens: 'Antigravity stopped: this turn reached its output limit.',
  max_turn_requests: 'Antigravity stopped: this turn reached its limit of requests.',
  refusal: 'Antigravity declined to continue with this request.'
}

export function endOf(reason: StopReason): AgyTurnEnd {
  if (reason === 'end_turn') return { end: 'completed' }
  if (reason === 'cancelled') return { end: 'interrupted' }
  return { end: 'failed', copy: other(LIMIT_COPY[reason] ?? 'Antigravity stopped without finishing.') }
}

const ERROR_REPLY = /^\W*([A-Z_]+) \(code (\d{3})\): (.+)$/

export function answerEnd(end: AgyTurnEnd, answer: string | undefined): AgyTurnEnd {
  if (end.end !== 'completed' || answer === undefined) return end
  const text = answer.trim()
  if (isAgyVerifyReply(text)) return failedEnd({ failure: 'auth', message: text })
  const m = ERROR_REPLY.exec(text)
  if (!m) return end
  const line = text.replace(/^\W*/, '')
  return failedEnd(knownFailure(`Error ${m[2]}\nStatus: ${m[1]}\n${m[3]}`) ?? other(`Antigravity: ${line}`))
}

export const failedEnd = (copy: FailureCopy): AgyTurnEnd => ({ end: copy.planLimit ? 'planLimit' : 'failed', copy })

export function failureOf(err: unknown, started: boolean): FailureCopy {
  if (err instanceof AcpRpcError && err.code === ACP_ERROR.authRequired) return { failure: 'auth', message: AGY_SIGNED_OUT_MESSAGE }
  if (err instanceof AcpRpcError && err.code === ACP_LOCAL.gone) return stoppedCopy()
  const message = err instanceof Error ? err.message : String(err)
  if (!started) return other(`Antigravity couldn’t start this turn: ${message}`)
  const data = err instanceof AcpRpcError && err.data !== undefined ? `\n${JSON.stringify(err.data)}` : ''
  const line = message.split('\n', 1)[0]?.trim()
  return knownFailure(`${message}${data}`) ?? other(line ? `Antigravity: ${line}` : stoppedCopy().message)
}

export function usageOf(u: AcpUsage | null | undefined): Usage | null {
  if (!u) return null
  const [prompt, candidates] = [u.inputTokens ?? 0, u.outputTokens ?? 0]
  return { prompt, cached: u.cachedReadTokens ?? 0, candidates, thoughts: u.thoughtTokens ?? 0, total: u.totalTokens ?? prompt + candidates }
}
