// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import { sessionRoot, type HistoryPage } from '@shared/protocol'
import { GIST_CUT } from '@shared/nesting'
import type { AppToolDef, AppToolServer, Ports } from '../../ports'
import { reportsTo, turnReply } from './report-gist'
import { MESSAGE_BUS_SERVER } from '../../app-mcp-names'

export const READ_REPLY_MAX_CHARS = 60_000

const READ_REPLY_SHAPE = {
  session: z.string().describe("The session's id, as its report gives it"),
  report: z.number().int().positive().optional().describe("The report's number, from its header. Without it, the session's latest reply")
}

export const READ_REPLY_TOOLS: readonly AppToolDef[] = [
  {
    name: 'read_session_reply',
    description:
      `Read the whole reply behind a report from a session you started (a nested session). A report gives only the start of that reply, and a cut report ends with "${GIST_CUT.trim()}"; call this when you need the rest, e.g. findings it wrote out in full. \`session\` is the session id and \`report\` the number from the report's header; without \`report\` you get the session's latest reply.`,
    shape: READ_REPLY_SHAPE,
    annotations: { title: 'Read session reply', readOnlyHint: true, openWorldHint: false }
  }
]

export interface ReadReplyDeps {
  sessions: Pick<Ports['sessionStore'], 'getSession'>
  transcripts: Pick<Ports['transcripts'], 'getHistory'>
  records: Pick<NonNullable<Ports['nestRecords']>, 'list'>
}

function lastReply(page: HistoryPage): string | undefined {
  for (let i = page.items.length - 1; i >= 0; i--) {
    const it = page.items[i]
    if (it?.kind === 'assistant' && !it.compact && it.text.trim()) return it.text.trim()
  }
  return undefined
}

function capped(text: string): string {
  if (text.length <= READ_REPLY_MAX_CHARS) return text
  return `${text.slice(0, READ_REPLY_MAX_CHARS)}\n\n(cut at ${READ_REPLY_MAX_CHARS.toLocaleString('en-US')} characters; the rest is in that session)`
}

async function readReply(deps: ReadReplyDeps, origin: string, id: string, report?: number): Promise<string> {
  const child = deps.sessions.getSession(id.trim())
  if (!child || child.parentId !== origin) return `Error: ${JSON.stringify(id)} isn't a session you started. Use the session id from its report.`
  if (!child.agentSessionId) return 'That session has no reply yet.'
  if (report === undefined) {
    const reply = lastReply(await deps.transcripts.getHistory(sessionRoot(child), child.agentSessionId, { tail: true }))
    return reply ? capped(reply) : 'That session has no reply yet.'
  }
  const sent = reportsTo(deps.records.list(child.id), child.parentId)
  const ended = sent[report - 1]
  if (!ended) return `Error: that session has sent you ${sent.length} report${sent.length === 1 ? '' : 's'}, so there is no report ${report}.`
  const page = await deps.transcripts.getHistory(sessionRoot(child), child.agentSessionId, { all: true })
  const reply = turnReply(page, ended.at)
  return reply ? capped(reply) : 'That report has no reply text.'
}

export function readReplyToolServer(deps: ReadReplyDeps): AppToolServer {
  const call: AppToolServer['call'] = async (origin, tool, args) => {
    if (tool !== 'read_session_reply') return `Error: unknown tool "${tool}" on ${MESSAGE_BUS_SERVER}.`
    const a = z.object(READ_REPLY_SHAPE).safeParse(args)
    return a.success ? readReply(deps, origin, a.data.session, a.data.report) : `Error: invalid arguments for ${tool}.`
  }
  return { name: MESSAGE_BUS_SERVER, tools: READ_REPLY_TOOLS, call }
}
