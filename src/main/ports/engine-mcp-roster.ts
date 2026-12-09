// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { McpAuthOutcome, McpRoster, McpRosterRead } from '@shared/protocol'

export interface EngineMcpRoster {
  roster(cwd: string, agentSessionId?: string, read?: McpRosterRead): Promise<McpRoster>
  onChange(listener: () => void): () => void
  setEnabled(cwd: string, name: string, enabled: boolean, agentSessionId?: string): Promise<void>
  signIn(cwd: string, name: string, agentSessionId?: string): Promise<McpAuthOutcome>
}
