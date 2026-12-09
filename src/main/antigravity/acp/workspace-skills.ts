// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { access, readdir, readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import type { EngineSkill } from '@shared/protocol'
import { frontmatterField, skillDescription } from '@shared/skill-frontmatter'

export const SKILL_ROOTS: readonly string[] = ['.agents/skills', '.agent/skills']

async function searchedFolders(cwd: string): Promise<string[]> {
  const folders: string[] = []
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    folders.push(dir)
    if (await access(join(dir, '.git')).then(() => true, () => false)) return folders
    if (dirname(dir) === dir) return [resolve(cwd)]
  }
}

async function skillAt(path: string, entry: string): Promise<EngineSkill | undefined> {
  const text = await readFile(path, 'utf8').catch(() => undefined)
  if (text === undefined || frontmatterField(text, 'description') === undefined) return undefined
  const name = frontmatterField(text, 'name') || entry
  return { name, description: skillDescription(text), scope: 'repo', path, enabled: true, readOnly: true }
}

async function skillsIn(dir: string): Promise<EngineSkill[]> {
  const entries = (await readdir(dir).catch((): string[] => [])).sort()
  const skills = await Promise.all(entries.map((entry) => skillAt(join(dir, entry, 'SKILL.md'), entry)))
  return skills.filter((s) => s !== undefined)
}

export async function workspaceSkills(cwd: string): Promise<EngineSkill[]> {
  const dirs = (await searchedFolders(cwd)).flatMap((folder) => SKILL_ROOTS.map((root) => join(folder, root)))
  const byName = new Map<string, EngineSkill>()
  for (const skill of (await Promise.all(dirs.map(skillsIn))).flat()) if (!byName.has(skill.name)) byName.set(skill.name, skill)
  return [...byName.values()]
}
