// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, EngineScope } from './domain'

export interface SlashCommand {
  name: string
  description: string
  source?: 'builtin' | 'project' | 'user'
  argumentHint?: string
  aliases?: string[]
  kind?: 'command' | 'skill'
}

export interface PaletteItem {
  kind: 'command' | 'skill' | 'agent'
  name: string
  description: string
  source: 'builtin' | 'project' | 'user'
}

export interface FileRef {
  path: string
  ignored?: boolean
  root?: string
}

export interface EngineSkill {
  name: string
  description: string
  scope: 'repo' | 'user' | 'system' | 'admin'
  path: string
  enabled: boolean
  plugin?: string
  readOnly?: true
}

export interface ComposerApi {
  listPalette(sessionId: string): Promise<PaletteItem[]>
  engineSkills(scope: EngineScope): Promise<EngineSkill[] | null>
  setEngineSkillEnabled(scope: EngineScope, path: string, enabled: boolean): Promise<void>
  listUserSkills(): Promise<PaletteItem[]>
  appEngineSkills(engine: AgentEngine): Promise<EngineSkill[]>
  setAppEngineSkillEnabled(engine: AgentEngine, path: string, enabled: boolean): Promise<void>
  listFiles(sessionId: string, query: string): Promise<FileRef[]>
  listProjectPalette(projectId: string, engine?: AgentEngine): Promise<PaletteItem[]>
  listProjectFiles(projectId: string, query: string, dirs?: string[]): Promise<FileRef[]>
}
