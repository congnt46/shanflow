// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AcpSession } from './acp-session'
import { cancelledAnswer } from './stray'
import type { PromptResult } from './wire/types'

const TIMEOUT_MS = 30_000

export async function remoteCommand(session: AcpSession, text: string, timeoutMs = TIMEOUT_MS): Promise<string> {
  let reply = ''
  let closed: (err: Error) => void = () => undefined
  const lost = new Promise<never>((_, reject) => (closed = reject))
  const release = session.attach({
    update: (u) => {
      if (u.sessionUpdate === 'agent_message_chunk' && u.content.type === 'text') reply += u.content.text
    },
    request: (req) => Promise.resolve(cancelledAnswer(req)),
    closed: (why) => closed(new Error(`agy closed (${why})`))
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      session.conn.notify('session/cancel', { sessionId: session.acpSessionId })
      reject(new Error('agy did not answer the command'))
    }, timeoutMs)
  })
  try {
    await Promise.race([session.conn.request<PromptResult>('session/prompt', { sessionId: session.acpSessionId, prompt: [{ type: 'text', text }] }), lost, timeout])
    return reply
  } finally {
    clearTimeout(timer)
    await new Promise((resolve) => setImmediate(resolve))
    release()
  }
}
