// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentSummary, EngineSkill, SlashCommand } from '@shared/protocol'
import type { EnginePalette } from '../../ports'
import type { AcpSideHost } from './run-deps'
import type { AvailableCommand, SessionUpdate } from './wire/types'
import { workspaceSkills } from './workspace-skills'

type CommandsUpdate = Extract<SessionUpdate, { sessionUpdate: 'available_commands_update' }>

export function slashCommandOf(c: AvailableCommand): SlashCommand {
  const hint = c.input?.hint
  return { name: c.name.replace(/^\//, ''), description: c.description, source: 'builtin', kind: 'command', ...(hint ? { argumentHint: hint } : {}) }
}

const isCommands = (u: SessionUpdate): u is CommandsUpdate => u.sessionUpdate === 'available_commands_update'

export const REMOTE_COMMAND = 'remote-control'

export class AcpPalette implements EnginePalette {
  private readonly lists = new Map<string, SlashCommand[]>()
  private readonly skillRows = new Map<string, SlashCommand[]>()

  public constructor(private readonly pluginSkills: (cwd: string, quick: boolean) => Promise<EngineSkill[]> = () => Promise.resolve([])) {}

  public observe(sessionId: string, update: SessionUpdate): void {
    if (isCommands(update)) this.lists.set(sessionId, update.availableCommands.map(slashCommandOf).filter((c) => c.name !== REMOTE_COMMAND))
  }

  public push(update: SessionUpdate, host: AcpSideHost): void {
    if (isCommands(update)) host.emit({ type: 'commands.updated', sessionId: host.sessionId, commands: this.commands(host.sessionId) })
  }

  public commands(sessionId: string, skills?: SlashCommand[]): SlashCommand[] {
    if (skills) this.skillRows.set(sessionId, skills)
    const rows = this.skillRows.get(sessionId) ?? []
    const byName = new Map(rows.map((r) => [r.name, r]))
    const listed = (this.lists.get(sessionId) ?? []).map((c) => {
      const s = byName.get(c.name)
      return s ? { ...c, kind: 'skill' as const, ...(s.source ? { source: s.source } : {}) } : c
    })
    const named = new Set(listed.map((c) => c.name))
    return [...listed, ...rows.filter((r) => !named.has(r.name))]
  }

  public forget(sessionId: string): void {
    this.lists.delete(sessionId)
    this.skillRows.delete(sessionId)
  }

  public async skills(cwd: string, quick = false): Promise<EngineSkill[]> {
    const [own, plugins] = await Promise.all([workspaceSkills(cwd), this.pluginSkills(cwd, quick).catch((): EngineSkill[] => [])])
    const names = new Set(own.map((s) => s.name))
    return [...own, ...plugins.filter((s) => !names.has(s.name))]
  }

  public setSkillEnabled(): Promise<void> {
    return Promise.reject(new Error('Antigravity keeps its own skills.'))
  }

  public agents(): Promise<AgentSummary[]> {
    return Promise.resolve([])
  }
}
