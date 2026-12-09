// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { win32 } from 'path'

const isWin = (): boolean => process.platform === 'win32'

export const nativePath = (p: string): string => (isWin() ? win32.normalize(p) : p)

export const pathKey = (p: string): string => (isWin() ? win32.normalize(p).toLowerCase() : p)

export const isWithinPath = (path: string, folder: string): boolean => {
  const p = pathKey(path)
  const f = pathKey(folder).replace(/[\\/]+$/, '')
  return p === f || p.startsWith(f + (isWin() ? '\\' : '/'))
}
