// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import type { CodeReviewOutcome } from '@shared/protocol'
import { MAX_REVIEW_FINDINGS, parseCodeReview } from '@shared/code-review'
import type { AppToolDef, AppToolServer } from '../../ports'
import { MESSAGE_BUS_SERVER } from '../../app-mcp-names'

const TARGET = z
  .object({
    kind: z.enum(['uncommitted', 'branch', 'commit']).describe('What you reviewed.'),
    branch: z.string().optional().describe('For a branch: its name as you read it, e.g. "origin/feat/sso".'),
    base: z.string().optional().describe('For a branch: the branch you compared it against.'),
    sha: z.string().optional().describe('For a commit: its hash.'),
    title: z.string().optional().describe('For a commit: its subject line.')
  })
  .describe('What the review read; it names the card.')

const FINDING = z.object({
  id: z.string().optional().describe("A short id of your own; by default the finding's place in the list, from 1."),
  title: z.string().describe('The claim alone, at most 60 characters: no reason or consequence. It labels the row.'),
  file: z.string().describe('Path of the file, relative to this folder.'),
  line: z.number().int().describe('The line it is on, from 1.'),
  end_line: z.number().int().optional().describe('The last line, for a range.'),
  summary: z
    .string()
    .describe(
      'Two or three short sentences that add to the title, not repeat it. Start with the problem as a user of the code would see it. Next say where it happens and what sets it off. End with "Fix:" and the change to make, or what to check if you are not sure. If the same mistake is in several places, report it once and name the other places here.'
    ),
  failure: z.string().optional().describe('How it goes wrong: the inputs or state, and what happens.'),
  priority: z.number().int().min(0).max(3).optional().describe('0 (fix before merging) to 3 (minor).'),
  category: z.string().optional().describe('One or two words, e.g. "correctness".'),
  unconfirmed: z.boolean().optional().describe("True when you couldn't confirm it.")
})

const OUTCOME = z.object({
  id: z.string().describe("The finding's id."),
  outcome: z
    .enum(['fixed', 'no_change_needed', 'skipped'])
    .describe(
      '`fixed`; `no_change_needed` when the finding was wrong or already handled; `skipped` when it is real but not done.'
    )
})

const REPORT_CODE_REVIEW_SHAPE = {
  target: TARGET,
  findings: z
    .array(FINDING)
    .optional()
    .describe(
      `What you found, most important first, at most ${MAX_REVIEW_FINDINGS}. An empty list when nothing is worth fixing.`
    ),
  outcomes: z
    .array(OUTCOME)
    .optional()
    .describe("After a fix: each finding's id with its outcome. Send it without findings.")
}

export const REPORT_CODE_REVIEW_TOOLS: readonly AppToolDef[] = [
  {
    name: 'report_code_review',
    description:
      "Shows your code review to the user as a Code review card they can fix from. Use it only when the request asks you to report the review with this tool; a review asked for in other words, or one you start yourself, is a written answer.\nThe code needs to be in this folder. If a merge request's branch isn't, fetch it first.\nRead the change, then call this once with what you found, most important first, each on a file and line. If nothing is worth fixing, call it with no findings. The card shows each finding's title, place and summary, so listing them again in your reply repeats it; a line or two on the overall verdict is enough.\nAfter you fix findings, call it again with the same `target` and only `outcomes`: each finding's id with fixed, no_change_needed or skipped.",
    shape: REPORT_CODE_REVIEW_SHAPE,
    annotations: { title: 'Code review', readOnlyHint: true, openWorldHint: false },
    alwaysLoad: true
  }
]

const NOTHING =
  'Error: nothing was shown. Call report_code_review with `findings` (an empty list when nothing is worth fixing), or with the same `target` and only `outcomes` after a fix.'
const NONE_VALID =
  'Error: no finding could be shown, so nothing was. Each finding needs a title, a file, a line (from 1) and a summary. Call report_code_review again with them.'
const VERDICT =
  "The user sees these findings on the card, just above your reply, so your reply needn't describe them again: a line or two on the overall verdict, such as whether the change is ready to merge, is enough."
const REREPORT =
  'After you fix any of them, call report_code_review again with the same `target` and only `outcomes`: each id with fixed, no_change_needed or skipped.'
const OUTCOME_WORDS: Record<CodeReviewOutcome, string> = {
  fixed: 'fixed',
  no_change_needed: 'no change needed',
  skipped: 'skipped'
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

function idList(ids: readonly string[]): string {
  const counted = ids.every((id, i) => id === String(i + 1))
  const list = counted && ids.length > 1 ? `1–${ids.length}` : ids.join(', ')
  return `${ids.length === 1 ? 'id' : 'ids'} ${list}`
}

export function codeReviewReply(args: Record<string, unknown>): string {
  const call = parseCodeReview(args)
  const sent = Array.isArray(args.findings) ? args.findings.length : 0
  if (!call) return sent ? NONE_VALID : NOTHING
  if (call.findings) {
    const ids = call.findings.map((f) => f.id)
    if (!ids.length) return 'Code review shown: no findings.'
    const left = sent - ids.length
    return [
      `Code review shown: ${plural(ids.length, 'finding')} (${idList(ids)}).`,
      ...(left > 0
        ? [
            `${plural(left, 'finding')} left out: each needs a title, a file, a line and a summary, and at most ${MAX_REVIEW_FINDINGS} are shown.`
          ]
        : []),
      VERDICT,
      REREPORT
    ].join('\n')
  }
  const counts = (Object.keys(OUTCOME_WORDS) as CodeReviewOutcome[]).flatMap((o) => {
    const n = call.outcomes?.filter((x) => x.outcome === o).length ?? 0
    return n ? [`${n} ${OUTCOME_WORDS[o]}`] : []
  })
  return `Code review updated: ${counts.join(', ')}.`
}

export function codeReviewToolServer(): AppToolServer {
  return {
    name: MESSAGE_BUS_SERVER,
    tools: REPORT_CODE_REVIEW_TOOLS,
    call: async (_origin, tool, args) =>
      tool === 'report_code_review' ? codeReviewReply(args) : `Error: unknown tool "${tool}" on ${MESSAGE_BUS_SERVER}.`
  }
}
