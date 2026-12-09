// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'
import type { AsideLookup } from '@shared/protocol'
import type { AsideStream } from '../../ports'
import { arg } from '../step-cards'
import type { ToolRef } from '../step-types'
import type { AcpPayload } from './acp-step'
import type { AgyProfile } from './agy-profile'
import { outcomeFor, payloadOf } from './permissions'
import { ReadFence } from './read-fence'
import { kindOf, toolRefOf } from './tool-map'
import type { AcpReverseRequest } from './wire/connection'
import type { PermissionOutcome, PermissionRequest, SessionUpdate } from './wire/types'

export class AsideTurn {
  private text = ''
  public readonly refused: string[] = []
  private readonly calls = new Map<string, AcpPayload>()
  private readonly lookups = new Map<string, AsideLookup>()
  private readonly fence: ReadFence

  public constructor(
    folders: readonly string[],
    private readonly stream: AsideStream,
    private readonly toolNames: AgyProfile['toolNames'],
    home: string
  ) {
    this.fence = new ReadFence(folders, toolNames, home)
  }

  public get answer(): string {
    return this.text
  }

  public update(u: SessionUpdate): void {
    if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') return this.read(u)
    if (u.sessionUpdate !== 'agent_message_chunk' || u.content.type !== 'text' || !u.content.text) return
    this.text += u.content.text
    this.stream.onDelta(u.content.text)
  }

  public async request(req: AcpReverseRequest): Promise<unknown> {
    if (req.method !== 'session/request_permission') return { action: 'cancel' }
    return { outcome: await this.permission(req.params) }
  }

  private async permission(req: PermissionRequest): Promise<PermissionOutcome> {
    const call = payloadOf(this.calls.get(req.toolCall.toolCallId), req.toolCall)
    this.calls.set(call.toolCallId, call)
    if (kindOf(call, this.toolNames) !== 'fetch') {
      const allowed = this.fence.allows(call)
      if (!allowed) this.refused.push(call.title.slice(0, 80))
      return outcomeFor(req.options, allowed ? 'allow' : 'deny')
    }
    const lookup = webLookup(call.toolCallId, toolRefOf(call, this.toolNames))
    if (!(await this.stream.approveWeb(lookup))) return outcomeFor(req.options, 'deny')
    this.show({ ...lookup, state: 'reading' })
    return outcomeFor(req.options, 'allow')
  }

  private read(u: Extract<SessionUpdate, { sessionUpdate: 'tool_call' | 'tool_call_update' }>): void {
    const call = payloadOf(this.calls.get(u.toolCallId), u)
    this.calls.set(call.toolCallId, call)
    const kind = kindOf(call, this.toolNames)
    const done = call.status === 'completed' || call.status === 'failed'
    const seen = this.lookups.get(call.toolCallId)
    if (kind === 'fetch' && seen?.state === 'reading' && done) return this.show({ ...seen, state: 'done' })
    if (kind !== 'read' || (seen && (!done || seen.state === 'done'))) return
    const path = this.fence.pathOf(call)
    this.show({ id: call.toolCallId, kind: 'file', label: basename(path) || path, target: path, state: done ? 'done' : 'reading' })
  }

  private show(lookup: AsideLookup): void {
    this.lookups.set(lookup.id, lookup)
    this.stream.onLookup(lookup)
  }
}

export function webLookup(stepId: string, tool: ToolRef): AsideLookup {
  const url = arg(tool, 'url')
  if (url) return { id: stepId || randomUUID(), kind: 'site', label: hostOf(url), target: url, state: 'asking' }
  const query = arg(tool, 'query')
  return { id: stepId || randomUUID(), kind: 'search', label: query, target: query, state: 'asking' }
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
