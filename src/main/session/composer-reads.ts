// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename } from 'path'
import { sessionEngine } from '@shared/codex'
import type { AgentEngine, AgentSummary, DirEntry, EngineScope, EngineSkill, FileRef, PaletteItem, SkillDoctorFacts, SlashCommand } from '@shared/protocol'
import { sessionRoot } from '@shared/protocol'
import type { AgentRun, EnginePalette, Ports } from '../ports'
import { resolveProjectPaths } from '../file-viewer/resolve-paths'
import { isFilesRoot } from './files-root'
import { requireSession } from './session-lookup'

export interface ComposerReadsHost {
  liveRun: (sessionId: string) => AgentRun | undefined
  parkedRun: (sessionId: string) => AgentRun | undefined
}

type ComposerReadsPorts = Pick<Ports, 'sessionStore' | 'projectStore' | 'files' | 'agent' | 'settings' | 'enginePalette' | 'projectConfig'>

const slashSkill = (s: EngineSkill): SlashCommand => ({
  name: s.name,
  description: s.description,
  kind: 'skill',
  ...(s.scope === 'repo' ? { source: 'project' } : s.scope === 'user' ? { source: 'user' } : {})
})

async function paletteItems(port: EnginePalette, root: string): Promise<PaletteItem[]> {
  const [skills, agents] = await Promise.all([port.skills(root).catch(() => []), port.agents(root).catch(() => [])])
  return [
    ...skills.filter((s) => s.enabled).map(slashSkill).map(
      (c): PaletteItem => ({ kind: c.kind ?? 'command', name: c.name, description: c.description, source: c.source ?? 'builtin' })
    ),
    ...agents.map((a): PaletteItem => ({ kind: 'agent', name: a.name, description: a.description, source: 'builtin' }))
  ]
}

function queryIn(dir: string, query: string): string {
  const name = basename(dir).toLowerCase()
  const q = query.toLowerCase()
  if (q.startsWith(`${name}/`)) return query.slice(name.length + 1)
  return q && name.startsWith(q) ? '' : query
}

export class ComposerReads {
  public constructor(
    private readonly ports: ComposerReadsPorts,
    private readonly engine: ComposerReadsHost
  ) {}

  public listPalette(sessionId: string): PaletteItem[] {
    const session = requireSession(this.ports, sessionId)
    return this.ports.files.listPalette(sessionRoot(session))
  }

  public async engineSkills(scope: EngineScope): Promise<EngineSkill[] | null> {
    const own = this.palette(scope)
    return own ? own.port.skills(own.root) : null
  }

  public setEngineSkillEnabled(scope: EngineScope, path: string, enabled: boolean): Promise<void> {
    const own = this.palette(scope)
    if (!own) throw new Error('This engine reads its skills from disk')
    return own.port.setSkillEnabled(path, enabled)
  }

  public listOutputStyles(sessionId: string): Promise<string[]> {
    const warm = this.engine.liveRun(sessionId) ?? this.engine.parkedRun(sessionId)
    return warm?.listOutputStyles?.().catch(() => []) ?? Promise.resolve([])
  }

  public async readSkillDoctor(sessionId: string | null): Promise<SkillDoctorFacts> {
    const warm = sessionId ? (this.engine.liveRun(sessionId) ?? this.engine.parkedRun(sessionId)) : undefined
    const listingTokens = (await warm?.skillListingTokens?.().catch(() => null)) ?? null
    return { usage: this.ports.projectConfig.readSkillUsage(), listingTokens }
  }

  public listFiles(sessionId: string, query: string): Promise<FileRef[]> {
    const session = requireSession(this.ports, sessionId)
    return this.searchFolders(sessionRoot(session), session.extraDirs, query)
  }

  private async searchFolders(root: string, dirs: string[] = [], query: string): Promise<FileRef[]> {
    const search = this.ports.files
    const [own, ...added] = await Promise.all([
      search.searchFiles(root, query),
      ...dirs.map((dir) => search.searchFiles(dir, queryIn(dir, query)).catch((): FileRef[] => []))
    ])
    return [...own!, ...added.flatMap((refs, i) => refs.map((ref) => ({ ...ref, root: dirs[i]! })))]
  }

  public async listProjectPalette(projectId: string, engine?: AgentEngine): Promise<PaletteItem[]> {
    const project = this.ports.projectStore.getProject(projectId)
    if (!project) return []
    const port = engine && this.ports.enginePalette?.[engine]
    return port ? paletteItems(port, project.path) : this.ports.files.listPalette(project.path)
  }

  public listProjectFiles(projectId: string, query: string, dirs?: string[]): Promise<FileRef[]> {
    const project = this.ports.projectStore.getProject(projectId)
    return project ? this.searchFolders(project.path, dirs, query) : Promise.resolve([])
  }

  public listRootDir(root: string, relDir: string): Promise<DirEntry[]> {
    return isFilesRoot(this.ports, root) ? this.ports.files.listDir(root, relDir) : Promise.resolve([])
  }

  public filterRootFiles(root: string, query: string): Promise<string[]> {
    return isFilesRoot(this.ports, root) ? this.ports.files.filterFiles(root, query) : Promise.resolve([])
  }

  public resolveRootPaths(root: string, paths: string[]): Record<string, string> {
    return resolveProjectPaths(paths, isFilesRoot(this.ports, root) ? root : undefined)
  }

  public async listCommands(sessionId: string): Promise<SlashCommand[]> {
    const own = this.palette(sessionId)
    if (own) {
      const rows = (await own.port.skills(own.root, true).catch((): EngineSkill[] => [])).filter((s) => s.enabled).map(slashSkill)
      return own.port.commands ? own.port.commands(sessionId, rows) : rows
    }
    const warm = this.engine.liveRun(sessionId) ?? this.engine.parkedRun(sessionId)
    const native = warm?.listCommands ? await warm.listCommands() : []
    if (native.length) return native
    const session = requireSession(this.ports, sessionId)
    return this.ports.files
      .listPalette(sessionRoot(session))
      .filter((c) => c.kind !== 'agent')
      .map((c) => ({
        name: c.name,
        description: c.description,
        source: c.source,
        kind: c.kind === 'skill' ? ('skill' as const) : ('command' as const)
      }))
  }

  public async listAgents(sessionId: string): Promise<AgentSummary[]> {
    const own = this.palette(sessionId)
    if (own) return own.port.agents(own.root)
    const warm = this.engine.liveRun(sessionId) ?? this.engine.parkedRun(sessionId)
    const native = warm?.listAgents ? await warm.listAgents() : []
    if (native.length) return native
    const session = requireSession(this.ports, sessionId)
    return this.ports.files
      .listPalette(sessionRoot(session))
      .filter((c) => c.kind === 'agent')
      .map((c) => ({ name: c.name, description: c.description }))
  }

  private palette(scope: EngineScope): { port: EnginePalette; root: string } | undefined {
    if (typeof scope !== 'string') {
      const port = this.ports.enginePalette?.[scope.engine]
      const project = this.ports.projectStore.getProject(scope.projectId)
      return port && project ? { port, root: project.path } : undefined
    }
    const session = requireSession(this.ports, scope)
    const port = this.ports.enginePalette?.[sessionEngine(session)]
    return port ? { port, root: sessionRoot(session) } : undefined
  }
}
