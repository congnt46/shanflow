// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename, dirname } from 'path'
import type { BranchChanges, ChangesSummary, ChangeType, DiffIgnore, FileChange } from '@shared/protocol'
import { git, clog, isGitRepo } from './git-exec'
import { classifyStatus, isBinaryDiff, parseUnifiedDiff } from './diff-parse'
import { binarySizeDelta, diffIgnoreFlags, fileDiff } from './file-size'

const DIFF_CONCURRENCY = 8
const APP_WORKTREES = '.claude/worktrees/'

interface ChangeEntry {
  path: string
  changeType: ChangeType
  untracked: boolean
  conflicted?: boolean
  oldPath?: string
}

const UNMERGED = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'])

function chunkPath(chunk: string): string | null {
  const nl = chunk.indexOf('\n')
  const head = chunk.slice('diff --git '.length, nl < 0 ? undefined : nl)
  if (!head.startsWith('a/') || head.length % 2 === 0) return null
  const path = head.slice(2, 2 + (head.length - 5) / 2)
  return head === `a/${path} b/${path}` ? path : null
}

async function batchDiffs(cwd: string, base: string, ignore: DiffIgnore): Promise<Map<string, string>> {
  const byPath = new Map<string, string>()
  try {
    const raw = await git(cwd, ['-c', 'core.quotePath=false', 'diff', ...diffIgnoreFlags(ignore), '--no-renames', base])
    for (const chunk of raw.split(/^(?=diff --git )/m)) {
      const path = chunkPath(chunk)
      if (path != null) byPath.set(path, chunk)
    }
  } catch (e) {
    clog.debug(`batch diff failed in ${cwd} vs ${base}: ${e instanceof Error ? e.message : e}`)
  }
  return byPath
}

async function summarize(
  cwd: string,
  entries: ChangeEntry[],
  base?: string,
  ignore: DiffIgnore = 'none'
): Promise<ChangesSummary> {
  const batched = base ? await batchDiffs(cwd, base, ignore) : null
  const files: FileChange[] = new Array(entries.length)
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < entries.length) {
      const i = next++
      const entry = entries[i]
      if (!entry) continue
      const raw =
        (!entry.untracked && !entry.oldPath ? batched?.get(entry.path) : undefined) ??
        (await fileDiff(cwd, entry.path, entry.untracked, { base, oldPath: entry.oldPath, ignore }))
      const { hunks, additions, deletions, truncated } = parseUnifiedDiff(raw)
      const binary = isBinaryDiff(raw)
      files[i] = {
        path: entry.path,
        fileName: basename(entry.path),
        dir: dirname(entry.path) === '.' ? '' : dirname(entry.path) + '/',
        changeType: entry.changeType,
        ...(entry.conflicted ? { conflicted: true } : {}),
        ...(entry.oldPath ? { oldPath: entry.oldPath } : {}),
        additions,
        deletions,
        ...(binary ? { binary: true, sizeDelta: await binarySizeDelta(cwd, entry, base) } : {}),
        ...(truncated ? { truncated: true } : {}),
        hunks
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(DIFF_CONCURRENCY, entries.length) }, worker))

  let totalAdd = 0
  let totalDel = 0
  for (const f of files) {
    totalAdd += f.additions
    totalDel += f.deletions
  }
  return { files, additions: totalAdd, deletions: totalDel, isGit: true }
}

async function statusRows(cwd: string): Promise<Array<{ code: string; path: string; oldPath?: string }>> {
  const porcelain = await git(cwd, ['status', '--porcelain=v1', '-uall', '-z'])
  const tokens = porcelain.split('\0')
  const rows: Array<{ code: string; path: string; oldPath?: string }> = []
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t === undefined || t.length < 4) continue
    const code = t.slice(0, 2)
    const path = t.slice(3)
    if (code.includes('R') || code.includes('C')) {
      const oldPath = tokens[++i]
      rows.push({ code, path, ...(oldPath !== undefined ? { oldPath } : {}) })
    } else rows.push({ code, path })
  }
  return rows.filter((r) => !r.path.startsWith(APP_WORKTREES))
}

async function untrackedEntries(cwd: string): Promise<ChangeEntry[]> {
  return (await statusRows(cwd))
    .filter((r) => r.code === '??')
    .map((r) => ({ path: r.path, changeType: 'N' as const, untracked: true }))
}

export async function getChanges(cwd: string, ignore: DiffIgnore = 'none'): Promise<ChangesSummary> {
  if (!(await isGitRepo(cwd))) {
    return { files: [], additions: 0, deletions: 0, isGit: false }
  }

  let entries: ChangeEntry[] = []
  try {
    entries = (await statusRows(cwd)).map((r) => ({
      path: r.path,
      changeType: classifyStatus(r.code),
      untracked: r.code.includes('?'),
      ...(UNMERGED.has(r.code) ? { conflicted: true } : {}),
      ...(r.oldPath ? { oldPath: r.oldPath } : {})
    }))
  } catch (e) {
    clog.warn(`git status failed in ${cwd}: ${e instanceof Error ? e.message : e}`)
    return { files: [], additions: 0, deletions: 0, isGit: true }
  }
  return summarize(cwd, entries, entries.some((e) => !e.untracked) ? 'HEAD' : undefined, ignore)
}

export async function getBranchChanges(
  cwd: string,
  base: string,
  ignore: DiffIgnore = 'none'
): Promise<BranchChanges> {
  const empty = { files: [], additions: 0, deletions: 0, isGit: true }
  if (!(await isGitRepo(cwd))) {
    return { summary: { ...empty, isGit: false }, base, mergeBase: null, reason: 'unknown-ref' }
  }
  try {
    await git(cwd, ['rev-parse', '--verify', '--quiet', `refs/heads/${base}`])
  } catch {
    return { summary: empty, base, mergeBase: null, reason: 'unknown-ref' }
  }
  let mergeBase = ''
  try {
    mergeBase = (await git(cwd, ['merge-base', base, 'HEAD'])).trim()
  } catch {
    return { summary: empty, base, mergeBase: null, reason: 'no-merge-base' }
  }
  try {
    const nameStatus = await git(cwd, ['diff', mergeBase, '--name-status', '--no-renames', '-z'])
    const fields = nameStatus.split('\0').filter((f) => f.length > 0)
    const tracked: ChangeEntry[] = []
    for (let i = 0; i + 1 < fields.length; i += 2) {
      const letter = fields[i]
      const path = fields[i + 1]
      if (letter === undefined || path === undefined) continue
      tracked.push({
        path,
        changeType: letter[0] === 'A' ? 'A' : letter[0] === 'D' ? 'D' : 'M',
        untracked: false
      })
    }
    const untracked = await untrackedEntries(cwd)
    const untrackedPaths = new Set(untracked.map((e) => e.path))
    const entries = [...tracked.filter((e) => !untrackedPaths.has(e.path)), ...untracked]
    const summary = await summarize(cwd, entries, mergeBase, ignore)
    return { summary, base, mergeBase }
  } catch (e) {
    clog.warn(`getBranchChanges failed in ${cwd} vs ${base}: ${e instanceof Error ? e.message : e}`)
    return { summary: empty, base, mergeBase, reason: 'no-merge-base' }
  }
}
