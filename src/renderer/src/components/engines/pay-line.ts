// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { EngineAuth, EngineState } from '@shared/protocol'

const STATE_SHORT: Record<EngineState, string | undefined> = {
  ready: undefined,
  unknown: undefined,
  'signed-out': 'not signed in',
  rejected: 'not signed in',
  missing: 'not installed',
  unsupported: 'unsupported',
  'cant-start': 'can’t start'
}

export const SIGNED_OUT_SHORT = STATE_SHORT['signed-out']!

export function planShort(auth: EngineAuth | undefined): string | undefined {
  switch (auth?.account) {
    case 'chatgpt':
      return auth.plan ? `ChatGPT ${auth.plan}` : 'ChatGPT'
    case 'apiKey':
      return 'API key'
    case 'bedrock':
      return 'Bedrock'
    case 'provider':
      return 'Codex config'
    case 'google':
      return 'Google'
    case undefined:
      return undefined
  }
}

export function payShort(auth: EngineAuth | undefined): string | undefined {
  if (!auth) return undefined
  return STATE_SHORT[auth.state] ?? planShort(auth)
}

export function payLong(auth: EngineAuth | undefined): string | undefined {
  switch (auth?.account) {
    case 'chatgpt':
      return auth.plan ? `Billed to your ChatGPT ${auth.plan} plan` : 'Billed to your ChatGPT plan'
    case 'apiKey':
      return 'Billed to your OpenAI API key'
    case 'bedrock':
      return 'Billed to your Amazon Bedrock account'
    case 'provider':
      return 'Billed by the model provider in your Codex config'
    case 'google':
      return 'Signed in with your Google account'
    case undefined:
      return undefined
  }
}
