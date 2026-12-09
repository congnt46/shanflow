// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentSummary, EngineSkill, SlashCommand } from '@shared/protocol'

export interface EnginePalette {
  skills(cwd: string, quick?: boolean): Promise<EngineSkill[]>
  setSkillEnabled(path: string, enabled: boolean): Promise<void>
  agents(cwd: string): Promise<AgentSummary[]>
  commands?(sessionId: string, skills?: SlashCommand[]): SlashCommand[]
}
