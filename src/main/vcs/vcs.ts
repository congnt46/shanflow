// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile } from 'child_process'
import { promisify } from 'util'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { ChangePick, UnpushedCommit, VcsState } from '@shared/protocol'
import { isGitRepo, gitBranch } from '../changes/git-exec'
import { logger } from '../platform/logger'
import { stagePick } from './partial-commit'
import { ghInstalled } from './push/gh'
import { assertGit } from './git-available'

const exec = promisify(execFile)
const vlog = logger('vcs')

async function git(cwd: string, args: string[]): Promise<string> {
  assertGit()
  const { stdout } = await exec('git', args, { cwd, maxBuffer: 32 * 1024 * 1024 })
  return stdout
}

async function gitIndexed(cwd: string, indexFile: string, args: string[]): Promise<string> {
  assertGit()
  const { stdout } = await exec('git', args, {
    cwd,
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, GIT_INDEX_FILE: indexFile }
  })
  return stdout
}

async function hasOriginRemote(cwd: string): Promise<boolean> {
  try {
    const out = await git(cwd, ['remote'])
    return out.split('\n').map((s) => s.trim()).includes('origin')
  } catch {
    return false
  }
}

async function hasUpstream(cwd: string): Promise<boolean> {
  try {
    await git(cwd, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'])
    return true
  } catch {
    return false
  }
}

async function unpushedCommits(cwd: string): Promise<UnpushedCommit[]> {
  const range = (await hasUpstream(cwd)) ? ['@{u}..HEAD'] : ['HEAD', '--not', '--remotes']
  try {
    const out = await git(cwd, ['log', ...range, '--format=%h%x1f%at%x1f%s'])
    return out
      .split('\n')
      .filter((l) => l.includes('\x1f'))
      .map((l) => {
        const [hash, at, subject] = l.split('\x1f')
        return { hash: (hash ?? '').trim(), subject: (subject ?? '').trim(), at: Number(at) * 1000 }
      })
  } catch {
    return []
  }
}

async function headShort(cwd: string): Promise<string | null> {
  try {
    return (await git(cwd, ['rev-parse', '--short', 'HEAD'])).trim() || null
  } catch {
    return null
  }
}

export async function probe(cwd: string): Promise<VcsState> {
  if (!(await isGitRepo(cwd))) {
    return { git: false, remote: false, gh: false, branch: null, unpushed: [], head: null }
  }
  const [branch, remote, gh, head] = await Promise.all([
    gitBranch(cwd),
    hasOriginRemote(cwd),
    ghInstalled(),
    headShort(cwd)
  ])
  const unpushed = remote ? await unpushedCommits(cwd) : []
  return { git: true, remote, gh, branch, unpushed, head }
}

async function renameSources(cwd: string, paths: string[]): Promise<string[]> {
  const wanted = new Set(paths)
  const fields = (await git(cwd, ['diff', '--cached', '--name-status', '-M', '-z']).catch(() => '')).split('\0')
  const sources: string[] = []
  for (let i = 0; i < fields.length; ) {
    const status = fields[i] ?? ''
    if (status.startsWith('R') && wanted.has(fields[i + 2] ?? '')) sources.push(fields[i + 1] ?? '')
    i += status.startsWith('R') || status.startsWith('C') ? 3 : 2
  }
  return sources
}

export async function commit(cwd: string, paths: string[], message: string): Promise<void> {
  if (paths.length === 0) throw new Error('No files selected to commit')
  await git(cwd, ['add', '--', ...paths])
  await git(cwd, ['commit', '-m', message, '--', ...paths, ...(await renameSources(cwd, paths))])
}

export async function track(cwd: string, paths: string[]): Promise<void> {
  if (paths.length === 0) throw new Error('No files to add')
  await git(cwd, ['add', '--', ...paths])
}

async function headExists(cwd: string): Promise<boolean> {
  try {
    await git(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD'])
    return true
  } catch {
    return false
  }
}

export async function commitPicks(cwd: string, chosen: ChangePick[], message: string): Promise<void> {
  if (chosen.length === 0) throw new Error('No files selected to commit')
  if (chosen.every((p) => p.changes === 'all')) {
    return commit(cwd, chosen.map((p) => p.path), message)
  }
  const sources = await renameSources(cwd, chosen.map((p) => p.path))
  const picks = [...chosen, ...sources.map((path): ChangePick => ({ path, changes: 'all' }))]
  const baseRef = (await headExists(cwd)) ? (await git(cwd, ['rev-parse', 'HEAD'])).trim() : null
  const scratch = mkdtempSync(join(tmpdir(), 'ccc-stage-'))
  const indexFile = join(scratch, 'index')
  try {
    if (baseRef) await gitIndexed(cwd, indexFile, ['read-tree', baseRef])
    for (const pick of picks) await stagePick(cwd, indexFile, baseRef, pick)
    const tree = (await gitIndexed(cwd, indexFile, ['write-tree'])).trim()
    const parent = baseRef ? ['-p', baseRef] : []
    const sha = (await git(cwd, ['commit-tree', tree, ...parent, '-m', message])).trim()
    await git(cwd, baseRef ? ['update-ref', 'HEAD', sha, baseRef] : ['update-ref', 'HEAD', sha])
    await git(cwd, ['reset', '-q', '--', ...picks.map((p) => p.path)])
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

const MAX_DRAFT_DIFF = 20_000

export async function draftContext(
  cwd: string,
  paths: string[]
): Promise<{ diff: string; recentSubjects: string[] }> {
  let diff = ''
  if (paths.length) {
    try {
      diff = (await git(cwd, ['diff', 'HEAD', '--', ...paths])).slice(0, MAX_DRAFT_DIFF)
    } catch (e) {
      vlog.debug(`draftContext diff failed: ${e instanceof Error ? e.message : e}`)
    }
  }
  let recentSubjects: string[] = []
  try {
    const out = await git(cwd, ['log', '-10', '--format=%s'])
    recentSubjects = out.split('\n').map((s) => s.trim()).filter(Boolean)
  } catch {
  }
  return { diff, recentSubjects }
}

const MAX_PR_SUBJECTS = 20

export async function prDraftContext(
  cwd: string,
  base?: string
): Promise<{ diff: string; recentSubjects: string[] }> {
  const ref = base?.trim()
  let diff = ''
  let recentSubjects: string[] = []
  if (ref) {
    try {
      diff = (await git(cwd, ['diff', `${ref}...HEAD`])).slice(0, MAX_DRAFT_DIFF)
    } catch (e) {
      vlog.debug(`prDraftContext diff failed: ${e instanceof Error ? e.message : e}`)
    }
    try {
      const out = await git(cwd, ['log', `${ref}..HEAD`, '--format=%s'])
      recentSubjects = out.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, MAX_PR_SUBJECTS)
    } catch {
    }
  }
  if (!diff && recentSubjects.length === 0) return draftContext(cwd, [])
  return { diff, recentSubjects }
}
