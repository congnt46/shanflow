// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'

interface OpenCard {
  sessionId: string
  events: AgentEvent[]
}

export class OpenGateLedger {
  private readonly cards = new Map<string, OpenCard>()
  private readonly queues = new Map<string, AgentEvent>()

  public observe(e: AgentEvent): void {
    const opened = openedCardId(e)
    if (opened !== undefined) return void this.cards.set(opened, { sessionId: (e as { sessionId: string }).sessionId, events: [e] })
    if (e.type === 'gate.deadline' || e.type === 'start.decided') this.cards.get(e.requestId)?.events.push(e)
    if (e.type === 'gate.cancelled' || e.type === 'schedule.decided') this.cards.delete(e.requestId)
    if (e.type === 'status' && !e.status.startsWith('awaiting')) this.settleAll(e.sessionId)
    if (e.type === 'queue.state') this.keepQueue(e)
  }

  public snapshot(): AgentEvent[] {
    return [...[...this.cards.values()].flatMap((c) => c.events), ...this.queues.values()]
  }

  private keepQueue(e: Extract<AgentEvent, { type: 'queue.state' }>): void {
    if (e.items.length || e.paused || e.held) this.queues.set(e.sessionId, e)
    else this.queues.delete(e.sessionId)
  }

  private settleAll(sessionId: string): void {
    for (const [id, card] of this.cards) if (card.sessionId === sessionId) this.cards.delete(id)
  }
}

function openedCardId(e: AgentEvent): string | undefined {
  switch (e.type) {
    case 'permission.request':
      return e.request.id
    case 'elicitation.asked':
      return e.elicitation.requestId
    case 'question.asked':
      return e.async ? undefined : e.requestId
    case 'message.confirm':
    case 'message.disambiguate':
    case 'start.proposed':
    case 'schedule.proposed':
      return e.requestId
    default:
      return undefined
  }
}
