// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile } from 'child_process'
import { randomUUID } from 'crypto'
import { promisify } from 'util'
import { homedir } from 'os'
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from 'fs'
import { rm } from 'fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'path'
import type { WorktreeFacts } from '@shared/protocol'
import { logger } from '../platform/logger'
import { assertGit } from './git-available'
import { appendExcludeLine } from './git-exclude'

const exec = promisify(execFile)
const wlog = logger('worktree')

async function git(cwd: string, args: string[]): Promise<string> {
  assertGit()
  const { stdout } = await exec('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 })
  return stdout
}

export interface GitWorktree {
  path: string
  branch: string | null
}

export async function listWorktrees(projectPath: string): Promise<GitWorktree[]> {
  const out = await git(projectPath, ['worktree', 'list', '--porcelain'])
  const entries: GitWorktree[] = []
  let current: Partial<GitWorktree> = {}
  for (const line of out.split('\n')) {
    if (line.startsWith('worktree ')) current = { path: line.slice('worktree '.length).trim() }
    else if (line.startsWith('branch ')) {
      current.branch = line.slice('branch '.length).trim().replace(/^refs\/heads\//, '')
    } else if (line === '' && current.path) {
      entries.push({ path: current.path, branch: current.branch ?? null })
      current = {}
    }
  }
  if (current.path) entries.push({ path: current.path, branch: current.branch ?? null })
  return entries
}

export async function addWorktree(
  projectPath: string,
  wtPath: string,
  branch: string,
  createOffBase?: string
): Promise<string> {
  const args = createOffBase
    ? ['worktree', 'add', wtPath, '-b', branch, createOffBase]
    : ['worktree', 'add', wtPath, branch]
  try {
    await git(projectPath, args)
  } catch (e) {
    throw new Error(gitSentence(e))
  }
  const real = realpathSync(wtPath)
  await excludeFromCheckout(projectPath, dirname(real)).catch((e) => wlog.warn(`worktrees folder not excluded: ${gitSentence(e)}`))
  return real
}

async function excludeFromCheckout(projectPath: string, dir: string): Promise<void> {
  const [top = '', common = ''] = (await git(projectPath, ['rev-parse', '--show-toplevel', '--git-common-dir'])).trim().split('\n')
  const rel = relative(top, dir)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return
  appendExcludeLine(join(resolve(projectPath, common), 'info', 'exclude'), `/${rel.split(sep).join('/')}/`)
}

function gitSentence(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e)
  const line = text.split('\n').map((l) => l.trim()).find((l) => /^(fatal|error):/.test(l))
  return (line ?? text).replace(/^(fatal|error):\s*/, '').replaceAll(homedir(), '~')
}

async function removeFolder(projectPath: string, wtPath: string): Promise<void> {
  try {
    await git(projectPath, ['worktree', 'remove', '--force', '--force', wtPath])
  } catch (e) {
    wlog.warn(`git kept ${wtPath}, deleting the folder: ${gitSentence(e)}`)
    await rm(wtPath, { recursive: true, force: true })
    await git(projectPath, ['worktree', 'prune'])
  }
}

export async function removeWorktree(
  projectPath: string,
  wtPath: string,
  opts: { force: boolean; deleteBranch?: string | undefined; forceDeleteBranch?: boolean }
): Promise<void> {
  if (opts.force) await removeFolder(projectPath, wtPath)
  else await git(projectPath, ['worktree', 'remove', wtPath])
  if (opts.deleteBranch) {
    try {
      await git(projectPath, ['branch', opts.forceDeleteBranch ? '-D' : '-d', opts.deleteBranch])
    } catch (e) {
      wlog.warn(`branch ${opts.deleteBranch} not deleted: ${e instanceof Error ? e.message : e}`)
    }
  }
}

export async function worktreeFacts(
  wtPath: string,
  branch: string,
  base: string
): Promise<WorktreeFacts> {
  const status = await git(wtPath, ['status', '--porcelain'])
  const lines = status.split('\n').filter(Boolean)
  const untrackedFiles = lines.filter((l) => l.startsWith('??')).length
  const uncommittedFiles = lines.length - untrackedFiles

  let branchOnlyCommits = 0
  try {
    const refs = (await git(wtPath, ['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes']))
      .split('\n')
      .filter(Boolean)
      .filter((r) => r !== `refs/heads/${branch}`)
    const out = await git(wtPath, ['rev-list', '--count', branch, ...refs.map((r) => `^${r}`)])
    branchOnlyCommits = parseInt(out.trim(), 10) || 0
  } catch (e) {
    wlog.warn(`branch-only count failed: ${e instanceof Error ? e.message : String(e)}`, branch)
    branchOnlyCommits = 1
  }

  let files = 0
  let additions = 0
  let deletions = 0
  try {
    const mergeBase = (await git(wtPath, ['merge-base', base, branch])).trim()
    const stat = await git(wtPath, ['diff', '--shortstat', mergeBase])
    files = parseInt(/(\d+) files? changed/.exec(stat)?.[1] ?? '0', 10)
    additions = parseInt(/(\d+) insertions?/.exec(stat)?.[1] ?? '0', 10)
    deletions = parseInt(/(\d+) deletions?/.exec(stat)?.[1] ?? '0', 10)
  } catch (e) {
    wlog.debug(`merge-base diff failed vs ${base}: ${e instanceof Error ? e.message : e}`)
  }
  return { uncommittedFiles, untrackedFiles, branchOnlyCommits, files, additions, deletions }
}

export async function changedFileCount(projectPath: string): Promise<number> {
  const out = await git(projectPath, ['status', '--porcelain', '--untracked-files=all'])
  return out.split('\n').filter(Boolean).length
}

export async function carryChanges(projectPath: string, wtPath: string): Promise<void> {
  const tag = `shanflow-move-${randomUUID()}`
  await gitOrSentence(projectPath, ['stash', 'push', '--include-untracked', '-m', tag])
  const sha = await stashOf(projectPath, tag)
  if (!sha) return
  try {
    await gitOrSentence(wtPath, ['stash', 'apply', '--index', sha])
  } catch (e) {
    await giveBack(projectPath, sha, tag)
    throw e
  }
  await dropStash(projectPath, tag)
}

async function gitOrSentence(cwd: string, args: string[]): Promise<string> {
  try {
    return await git(cwd, args)
  } catch (e) {
    throw new Error(gitSentence(e))
  }
}

async function stashEntry(cwd: string, tag: string): Promise<{ sha: string; ref: string } | undefined> {
  const out = await git(cwd, ['stash', 'list', '--format=%H %gd %gs'])
  const line = out.split('\n').find((l) => l.endsWith(`: ${tag}`))
  if (!line) return undefined
  const [sha = '', ref = ''] = line.split(' ')
  return { sha, ref }
}

const stashOf = async (cwd: string, tag: string): Promise<string | undefined> => (await stashEntry(cwd, tag))?.sha

async function dropStash(cwd: string, tag: string): Promise<void> {
  const entry = await stashEntry(cwd, tag)
  if (entry) await git(cwd, ['stash', 'drop', entry.ref]).catch((e) => wlog.warn(`stash ${tag} not dropped: ${gitSentence(e)}`))
}

async function giveBack(projectPath: string, sha: string, tag: string): Promise<void> {
  try {
    await git(projectPath, ['stash', 'apply', '--index', sha])
    await dropStash(projectPath, tag)
  } catch (e) {
    wlog.error(`changes not restored to ${projectPath}; they are kept in git stash "${tag}": ${gitSentence(e)}`)
  }
}

export async function seedWorktree(projectPath: string, wtPath: string): Promise<number> {
  const includeFile = join(projectPath, '.worktreeinclude')
  if (!existsSync(includeFile)) return 0
  const patterns = parseIgnoreSyntax(readFileSync(includeFile, 'utf8'))
  if (patterns.length === 0) return 0
  const ignored = (await git(projectPath, ['ls-files', '--others', '--ignored', '--exclude-standard']))
    .split('\n')
    .filter(Boolean)
  let copied = 0
  for (const rel of ignored) {
    if (!matchesInclude(patterns, rel)) continue
    const src = join(projectPath, rel)
    const dst = join(wtPath, rel)
    try {
      mkdirSync(dirname(dst), { recursive: true })
      copyFileSync(src, dst)
      copied++
    } catch (e) {
      wlog.warn(`seed copy failed for ${rel}: ${e instanceof Error ? e.message : e}`)
    }
  }
  wlog.info(`seeded ${copied} file(s) into ${wtPath}`)
  return copied
}

interface IncludePattern {
  regex: RegExp
  negated: boolean
  dirOnly: boolean
}

export function parseIgnoreSyntax(text: string): IncludePattern[] {
  const patterns: IncludePattern[] = []
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '')
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    let pat = line.trim()
    const negated = pat.startsWith('!')
    if (negated) pat = pat.slice(1)
    const dirOnly = pat.endsWith('/')
    if (dirOnly) pat = pat.slice(0, -1)
    const anchored = pat.startsWith('/') || pat.slice(0, -1).includes('/')
    if (pat.startsWith('/')) pat = pat.slice(1)
    let re = ''
    for (let i = 0; i < pat.length; i++) {
      const c = pat[i]
      if (c === undefined) continue
      if (c === '*') {
        if (pat[i + 1] === '*') {
          re += pat[i + 2] === '/' ? '(?:[^/]+/)*' : '.*'
          i += pat[i + 2] === '/' ? 2 : 1
        } else re += '[^/]*'
      } else if (c === '?') re += '[^/]'
      else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&')
    }
    const prefix = anchored ? '^' : '(?:^|.*/)'
    const suffix = dirOnly ? '/.+$' : '(?:/.*)?$'
    patterns.push({ regex: new RegExp(`${prefix}${re}${suffix}`), negated, dirOnly })
  }
  return patterns
}

export function matchesInclude(patterns: IncludePattern[], path: string): boolean {
  let included = false
  for (const p of patterns) {
    if (p.regex.test(path)) included = !p.negated
  }
  return included
}
