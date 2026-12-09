// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename, join } from 'path'
import type {
  AgentEvent,
  CreateWorktreeResult,
  IsolationSetup,
  Project,
  Session,
  SessionWorktree,
  ProjectWorktree,
  WorktreeCloseAction,
  WorktreeEntry,
  WorktreeFacts,
  WorktreeBranchPick,
  WorktreeSetupInfo
} from '@shared/protocol'
import { asProjectId, ownsWorktree } from '@shared/protocol'
import type { Ports } from '../ports'
import type { PersistedWorktree } from '../store/worktrees-meta'
import { worktreeBranch } from '@shared/worktree-names'
import { requireProject } from './session-lookup'
import { logger } from '../platform/logger'
import { isWithinPath, nativePath, pathKey } from '../platform/path-key'

const wlog = logger('worktree')

const WORKTREES_DIR = join('.claude', 'worktrees')
const NAME_RE = /^[A-Za-z0-9._-]+$/

type DiskWorktree = { path: string; branch: string | null }

type CoordinatorPorts = Pick<
  Ports,
  'sessionStore' | 'projectStore' | 'worktreeMetaStore' | 'worktreeGit' | 'changes' | 'groupStore' | 'folders'
>

const fold = (name: string): string => name.trim().toLowerCase()

const listedOf = (meta: PersistedWorktree): ProjectWorktree => ({
  projectId: asProjectId(meta.projectId),
  path: meta.path,
  name: meta.name,
  branch: meta.branch,
  createdBranch: meta.createdBranch,
  createdAt: meta.createdAt ?? 0
})

const ownsPath = (s: Pick<Session, 'worktree'>, path: string): boolean => ownsWorktree(s) && s.worktree?.path === path

export class WorktreeCoordinator {
  constructor(
    private readonly ports: CoordinatorPorts,
    private readonly emit: (e: AgentEvent) => void
  ) {}

  public setupForProject(projectId: string): Promise<WorktreeSetupInfo> {
    return this.setup(requireProject(this.ports, projectId))
  }

  public initGitForProject(projectId: string): Promise<string | null> {
    return this.ports.worktreeGit.init(requireProject(this.ports, projectId).path)
  }

  public listForProject(projectId: string): ProjectWorktree[] {
    return this.listed(requireProject(this.ports, projectId).id)
  }

  private listed(projectId: string): ProjectWorktree[] {
    return this.ports.worktreeMetaStore.listWorktreeMeta(projectId).filter((m) => !m.agentEntered).map(listedOf)
  }

  public async changedFilesForProject(projectId: string): Promise<number> {
    const project = requireProject(this.ports, projectId)
    return (await this.ports.worktreeGit.changedFiles?.(project.path).catch(() => 0)) ?? 0
  }

  public async createForProject(projectId: string, name: string, pick?: WorktreeBranchPick, carry = false): Promise<CreateWorktreeResult> {
    const project = requireProject(this.ports, projectId)
    if (!NAME_RE.test(name)) return { ok: false, reason: 'invalid' }
    if (this.nameTaken(project.id, name)) return { ok: false, reason: 'duplicate' }
    const existing = !!pick?.existing
    const base = await this.ports.changes.gitBranch(project.path)
    if (!base && !existing) return { ok: false, reason: 'git', message: 'Not a git repo', field: 'branch' }
    const branch = worktreeBranch(pick, name)
    const folder = join(project.path, WORKTREES_DIR, name)
    let path: string
    try {
      path = await this.ports.worktreeGit.add(project.path, folder, branch, existing ? undefined : (base ?? undefined))
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      return { ok: false, reason: 'git', message, field: message.includes(join(WORKTREES_DIR, name)) ? 'name' : 'branch' }
    }
    const refused = carry ? await this.carryInto(project, path, branch) : undefined
    if (refused) return refused
    await this.seed(project, path, name)
    const meta: PersistedWorktree = { projectId: project.id, path, name, branch, base: base ?? '', createdBranch: !existing, createdAt: Date.now() }
    this.ports.worktreeMetaStore.upsertWorktreeMeta(meta)
    this.emitList(project)
    return { ok: true, worktree: listedOf(meta) }
  }

  public async factsForPath(path: string): Promise<WorktreeFacts> {
    const meta = this.ports.worktreeMetaStore.getWorktreeMeta(path)
    if (!meta) throw new Error('Unknown worktree')
    const facts = await this.ports.worktreeGit.facts(path, meta.branch, meta.base)
    return meta.createdBranch ? facts : { ...facts, branchOnlyCommits: 0 }
  }

  public async removeListed(projectId: string, path: string): Promise<void> {
    const project = requireProject(this.ports, projectId)
    const meta = this.ports.worktreeMetaStore.getWorktreeMeta(path)
    await this.removeFolder(project, path, true, meta?.createdBranch ? meta.branch : undefined)
    this.emitList(project)
  }

  private async removeFolder(project: Project, path: string, force: boolean, deleteBranch: string | undefined): Promise<void> {
    await this.ports.folders?.worktreeRemoved(project.id, path)
    await this.ports.worktreeGit.remove(project.path, path, { force, deleteBranch, forceDeleteBranch: force })
    this.ports.worktreeMetaStore.deleteWorktreeMeta(path)
  }

  private async carryInto(project: Project, path: string, branch: string): Promise<CreateWorktreeResult | undefined> {
    try {
      await this.ports.worktreeGit.carry?.(project.path, path)
      return undefined
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      wlog.warn(`changes not carried into ${path}: ${message}`)
      await this.ports.worktreeGit
        .remove(project.path, path, { force: true, deleteBranch: branch, forceDeleteBranch: true })
        .catch((err) => wlog.warn(`refused worktree ${path} not removed: ${err instanceof Error ? err.message : err}`))
      return { ok: false, reason: 'git', message, field: 'branch' }
    }
  }

  private nameTaken(projectId: string, name: string): boolean {
    const folded = fold(name)
    return (
      this.ports.groupStore.listGroups().some((g) => g.projectId === projectId && fold(g.name) === folded) ||
      this.ports.worktreeMetaStore.listWorktreeMeta(projectId).some((m) => !m.agentEntered && fold(m.name) === folded)
    )
  }

  private async seed(project: Project, path: string, name: string): Promise<void> {
    this.ports.folders?.worktreeAdded(project.id, path, name)
    try {
      await this.ports.worktreeGit.seed(project.path, path)
    } catch (e) {
      wlog.warn(`seeding failed for ${path}: ${e instanceof Error ? e.message : e}`)
    }
  }

  async setup(project: Project): Promise<WorktreeSetupInfo> {
    const [currentBranch, branches] = await Promise.all([
      this.ports.changes.gitBranch(project.path),
      this.ports.changes.listBranches(project.path)
    ])
    const isGit = currentBranch != null || branches.length > 0
    if (!isGit) return { isGit, currentBranch: null, branches: [], worktrees: [] }
    return { isGit, currentBranch, branches, worktrees: await this.entries(project) }
  }

  async createForSession(project: Project, isolation: IsolationSetup): Promise<SessionWorktree> {
    if (isolation.adoptPath) return this.adopt(project, isolation)
    if (!NAME_RE.test(isolation.name)) throw new Error(`Invalid worktree name: ${isolation.name}`)
    const wtPath = join(project.path, WORKTREES_DIR, isolation.name)
    const realPath = await this.ports.worktreeGit.add(
      project.path,
      wtPath,
      isolation.branch,
      isolation.createBranch ? isolation.base : undefined
    )
    await this.seed(project, realPath, isolation.name)
    const wt: SessionWorktree = {
      path: realPath,
      name: isolation.name,
      branch: isolation.branch,
      base: isolation.base,
      createdBranch: isolation.createBranch
    }
    this.ports.worktreeMetaStore.upsertWorktreeMeta({ projectId: project.id, ...wt, createdAt: Date.now() })
    this.emitList(project)
    return wt
  }

  private async adopt(project: Project, isolation: IsolationSetup): Promise<SessionWorktree> {
    const path = isolation.adoptPath as string
    const meta = this.ports.worktreeMetaStore.getWorktreeMeta(path)
    const wt: SessionWorktree = {
      path,
      name: meta?.name ?? basename(path),
      branch: meta?.branch ?? isolation.branch,
      base: meta?.base ?? isolation.base,
      createdBranch: meta?.createdBranch ?? false
    }
    if (!meta) this.ports.worktreeMetaStore.upsertWorktreeMeta({ projectId: project.id, ...wt, createdAt: Date.now() })
    this.emitList(project)
    return wt
  }

  factsFor(wt: SessionWorktree): Promise<WorktreeFacts> {
    return this.ports.worktreeGit.facts(wt.path, wt.branch, wt.base)
  }

  async closeRuling(project: Project, wt: SessionWorktree, action: WorktreeCloseAction): Promise<void> {
    let ruling: 'keep' | 'remove' = action === 'remove' ? 'remove' : 'keep'
    if (action === 'auto') {
      const f = await this.factsFor(wt)
      ruling =
        f.uncommittedFiles === 0 && f.untrackedFiles === 0 && f.branchOnlyCommits === 0
          ? 'remove'
          : 'keep'
    }
    if (ruling === 'keep') {
      this.markKept(project.id, wt)
      this.emitList(project)
      return
    }
    try {
      await this.removeFolder(project, wt.path, action === 'remove', wt.createdBranch ? wt.branch : undefined)
    } catch (e) {
      wlog.warn(`remove failed for ${wt.path}, keeping: ${e instanceof Error ? e.message : e}`)
      this.markKept(project.id, wt)
    }
    this.emitList(project)
  }

  async reconcile(project: Project): Promise<void> {
    const managed = await this.managed(project)
    if (!managed) return
    const onDisk = new Map(managed.map((w) => [pathKey(w.path), w.branch]))
    for (const meta of this.ports.worktreeMetaStore.listWorktreeMeta(project.id)) {
      const key = pathKey(meta.path)
      if (!onDisk.has(key)) {
        await this.ports.folders?.worktreeRemoved(project.id, meta.path)
        this.ports.worktreeMetaStore.deleteWorktreeMeta(meta.path)
      } else {
        const branch = onDisk.get(key)
        if (branch && branch !== meta.branch) this.ports.worktreeMetaStore.upsertWorktreeMeta({ ...meta, branch })
      }
    }
    this.emitList(project)
  }

  private async managed(project: Project): Promise<DiskWorktree[] | undefined> {
    let disk: DiskWorktree[]
    try {
      disk = await this.ports.worktreeGit.list(project.path)
    } catch {
      return undefined
    }
    const prefix = join(project.path, WORKTREES_DIR)
    return disk.map((w) => ({ ...w, path: nativePath(w.path) })).filter((w) => isWithinPath(w.path, prefix))
  }

  private markKept(projectId: string, wt: SessionWorktree): void {
    this.ports.worktreeMetaStore.upsertWorktreeMeta({ projectId, ...wt, keptAt: Date.now() })
  }

  private async entries(project: Project): Promise<WorktreeEntry[]> {
    const managed = (await this.managed(project)) ?? []
    const sessions = this.ports.sessionStore.listAllSessions()
    const result: WorktreeEntry[] = []
    for (const w of managed) {
      const meta = this.ports.worktreeMetaStore.getWorktreeMeta(w.path)
      if (meta?.agentEntered) continue
      const bound = sessions.find((s) => ownsPath(s, w.path))
      const entry: WorktreeEntry = {
        path: w.path,
        name: meta?.name ?? basename(w.path),
        branch: w.branch ?? meta?.branch ?? '',
        base: meta?.base ?? 'main',
        createdBranch: meta?.createdBranch ?? false,
        ...(bound ? { sessionId: bound.id, sessionTitle: bound.title } : {}),
        ...(bound ? {} : meta?.keptAt ? { keptAt: meta.keptAt } : {})
      }
      result.push(entry)
    }
    return result
  }

  private emitList(project: Project): void {
    this.emit({ type: 'worktrees.changed', projectId: project.id, worktrees: this.listed(project.id) })
  }
}
