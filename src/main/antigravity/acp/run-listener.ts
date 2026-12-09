// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PermissionMode } from '@shared/protocol'
import type { StartTurnParams } from '../../ports'
import { workspacesOf } from '../conversation'
import type { AcpNormalizer } from './normalize'
import { AcpPermissions } from './permissions'
import { answerElicitation } from './elicitation'
import type { Live } from './run-deps'
import type { AcpListener } from './sessions'
import type { AcpCloseReason } from './wire/connection'

export interface ListenerHost {
  readonly params: StartTurnParams
  readonly turnId: string
  readonly normalizer: AcpNormalizer
  readonly signal: AbortSignal
  mode(): PermissionMode
  accepted(live: Live): void
  nextQuestionId(): string
  lost(why: AcpCloseReason): void
}

export function runListener(host: ListenerHost, live: Live): AcpListener {
  const permissions = permissionsOf(host, live)
  return {
    update: (u) => {
      host.accepted(live)
      live.pipeline.accept(u)
    },
    request: async (req, signal) => {
      if (req.method === 'session/request_permission') return { outcome: await permissions.answer(req.params, signal) }
      const anchor = { turnId: host.turnId, afterItemId: host.normalizer.lastItemId }
      return answerElicitation(req.params, { askUserInput: host.params.askUserInput, signal: AbortSignal.any([signal, host.signal]), anchor, id: host.nextQuestionId() })
    },
    closed: (why) => host.lost(why)
  }
}

function permissionsOf(host: ListenerHost, { session, pipeline }: Live): AcpPermissions {
  const { params, normalizer } = host
  return new AcpPermissions({
    sessionId: params.sessionId,
    turnId: host.turnId,
    cwd: params.cwd,
    roots: workspacesOf(params),
    toolNames: session.profile.toolNames,
    signal: host.signal,
    mode: () => host.mode(),
    requestPermission: (r) => params.requestPermission(session.shared ? { ...r, foreign: true } : r),
    known: (id) => pipeline.known(id),
    itemIdOf: (id) => normalizer.itemIdOfHook(id),
    denied: (call) => pipeline.denied(call)
  })
}
