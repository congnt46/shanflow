// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'fs'
import { dirname } from 'path'

export function appendExcludeLine(excludeFile: string, line: string): void {
  const current = existsSync(excludeFile) ? readFileSync(excludeFile, 'utf8') : ''
  if (current.split('\n').some((l) => l.trim() === line)) return
  mkdirSync(dirname(excludeFile), { recursive: true })
  appendFileSync(excludeFile, `${current && !current.endsWith('\n') ? '\n' : ''}${line}\n`)
}
