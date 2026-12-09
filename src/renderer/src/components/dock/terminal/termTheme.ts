// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ITheme } from '@xterm/xterm'

export function cssVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return v || fallback
}

export const isPaper = (): boolean => document.documentElement.dataset.theme === 'light'

const PAPER_ANSI: ITheme = {
  black: '#22272e',
  red: '#b0402f',
  green: '#3f6e2e',
  yellow: '#8a5f0c',
  blue: '#2f6395',
  magenta: '#7c55a8',
  cyan: '#1e6e73',
  white: '#5b636d',
  brightBlack: '#686f78',
  brightRed: '#b5432c',
  brightGreen: '#447332',
  brightYellow: '#8f6410',
  brightBlue: '#36689e',
  brightMagenta: '#8256b4',
  brightCyan: '#20727a',
  brightWhite: '#22272e'
}
const INK_ANSI: ITheme = { blue: '#6E9BD8', brightBlue: '#9DBDEC' }

export function termTheme(transparent: boolean): ITheme {
  const text = cssVar('--term-text', '#d7e0ea')
  return {
    ...(isPaper() ? PAPER_ANSI : INK_ANSI),
    background: transparent ? 'rgba(0, 0, 0, 0)' : cssVar('--term-bg', '#0a0d11'),
    foreground: text,
    cursor: text,
    selectionBackground: cssVar('--selection', 'rgba(79, 160, 220, 0.35)')
  }
}

export const termMinContrast = (): number => (isPaper() ? 4.5 : 1)

export function termFindInk(): { fill: string; bg: string; match: number; active: number } {
  const bg = cssVar('--term-bg', '#0a0d11')
  return isPaper()
    ? { fill: cssVar('--accent', '#d9a441'), bg, match: 0.35, active: 0.6 }
    : { fill: cssVar('--term-accent', '#d9a441'), bg, match: 0.25, active: 0.55 }
}
