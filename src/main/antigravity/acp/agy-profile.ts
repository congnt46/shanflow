// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import defaults from './agy-profile.json'
import { TOOL_KINDS, type AgentCapabilities } from './wire/types'

const ModeId = z.string().nullable()

export const AgyProfileSchema = z
  .object({
    modeIds: z.object({ default: ModeId, acceptEdits: ModeId, plan: ModeId, auto: ModeId }).strict(),
    modeVia: z.enum(['config', 'set_mode', 'none']),
    steer: z
      .object({ reply: z.enum(['immediate', 'with-turn', 'rejected']), lands: z.enum(['fold', 'settle']) })
      .strict(),
    cancel: z.object({ answersCancelled: z.boolean(), killsChildren: z.boolean() }).strict(),
    resume: z.enum(['resume', 'load', 'none']),
    compact: z.object({ viaCommand: z.boolean(), emitsUpdates: z.boolean() }).strict(),
    usage: z.object({ updates: z.boolean(), perTurnTokens: z.boolean() }).strict(),
    mcpHttp: z.boolean(),
    nativePlan: z.boolean(),
    alwaysOptions: z.boolean(),
    elicitation: z.boolean(),
    autoCompactRatio: z.number().gt(0).lte(1),
    toolNames: z.record(z.string(), z.enum(TOOL_KINDS)),
    remote: z
      .object({
        command: z.boolean(),
        link: z.enum(['reply', 'none']),
        phonePrompt: z.enum(['user_message_chunk', 'none']),
        turnEnd: z.enum(['usage_update', 'quiet']),
        answeredElsewhere: z.enum(['cancel_request', 'none']),
        persistsAcrossResume: z.boolean()
      })
      .strict()
  })
  .strict()

export type AgyProfile = z.infer<typeof AgyProfileSchema>

export const parseAgyProfile = (raw: unknown): AgyProfile => AgyProfileSchema.parse(raw)

export const AGY_PROFILE_DEFAULTS: AgyProfile = parseAgyProfile(defaults)

export function withCapabilities(profile: AgyProfile, caps: AgentCapabilities): AgyProfile {
  const resume = caps.sessionCapabilities?.resume ? 'resume' : caps.loadSession ? 'load' : 'none'
  return { ...profile, resume, mcpHttp: caps.mcpCapabilities?.http ?? false }
}
