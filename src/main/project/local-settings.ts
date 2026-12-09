// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, lstatSync, mkdirSync, readFileSync } from 'fs'
import { dirname, join, relative, sep } from 'path'
import { atomicWriteSync } from '../platform/atomic-write'
import { appendExcludeLine } from '../vcs/git-exclude'

export type LocalSettings = Record<string, unknown>

const isLink = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() ?? false

function readSettings(file: string): LocalSettings {
  if (!existsSync(file)) return {}
  const json: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error(`${file} is not a settings object`)
  return json as LocalSettings
}

function repoGitDir(from: string): string | undefined {
  for (let dir = from; ; dir = dirname(dir)) {
    const git = join(dir, '.git')
    if (existsSync(git)) return lstatSync(git).isDirectory() ? git : undefined
    if (dirname(dir) === dir) return undefined
  }
}

function excludeFromGit(projectPath: string, file: string): void {
  const gitDir = repoGitDir(projectPath)
  if (!gitDir) return
  appendExcludeLine(join(gitDir, 'info', 'exclude'), `/${relative(dirname(gitDir), file).split(sep).join('/')}`)
}

export function editLocalSettings(projectPath: string, edit: (settings: LocalSettings) => void): void {
  const dir = join(projectPath, '.claude')
  const file = join(dir, 'settings.local.json')
  if (isLink(dir) || isLink(file)) throw new Error(`${file} is a symbolic link`)
  const created = !existsSync(file)
  const settings = readSettings(file)
  const before = JSON.stringify(settings)
  edit(settings)
  if (JSON.stringify(settings) === before) return
  mkdirSync(dir, { recursive: true })
  atomicWriteSync(file, `${JSON.stringify(settings, null, 2)}\n`)
  if (created) excludeFromGit(projectPath, file)
}
