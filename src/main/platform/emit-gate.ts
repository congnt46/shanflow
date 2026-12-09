// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'

export interface NavigationDetails {
  isMainFrame: boolean
  isSameDocument: boolean
}

export function isRendererReload(nav: NavigationDetails): boolean {
  return nav.isMainFrame && !nav.isSameDocument
}

const MAX_PENDING = 1000
const WARN_EVERY = 100

export class EmitGate {
  private ready = false
  private pending: AgentEvent[] = []

  constructor(
    private readonly send: (event: AgentEvent) => void,
    private readonly warn: (message: string) => void = () => {}
  ) {}

  emit(event: AgentEvent): void {
    if (!this.ready) {
      this.pending.push(event)
      if (this.pending.length > MAX_PENDING) this.pending.shift()
      if (this.pending.length % WARN_EVERY === 0) {
        this.warn(`emit gate closed: ${this.pending.length} events buffered awaiting rendererReady`)
      }
      return
    }
    this.send(event)
  }

  markReady(first: readonly AgentEvent[] = []): void {
    this.ready = true
    const buffered = new Set(this.pending)
    const backlog = [...first.filter((e) => !buffered.has(e)), ...this.pending]
    this.pending = []
    for (const event of backlog) this.send(event)
  }

  suspend(): void {
    this.ready = false
  }

  reset(): void {
    this.ready = false
    this.pending = []
  }
}
