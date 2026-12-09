// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { McpCatalogEntry, McpConfigScope, McpServerConfig, McpServerFull } from '@shared/protocol'

export type Transport = 'stdio' | 'sse' | 'http'
export interface EnvRow {
  key: string
  value: string
}

export interface FormValues {
  transport: Transport
  command: string
  args: string
  url: string
  description: string
  envRows: EnvRow[]
}

export interface FormSeed extends FormValues {
  name: string
  scope: McpConfigScope
  editing: string | null
}

export const WHO: [McpConfigScope, string, string][] = [
  ['local', 'Local', 'only you, this project'],
  ['user', 'User', 'all your projects'],
  ['project', 'Project', 'everyone with the repo, in .mcp.json']
]

export const TRANSPORT_HINT: Record<Transport, string> = {
  stdio: 'It runs on your computer each time a Claude session starts.',
  sse: 'What the server sees leaves your machine on every call.',
  http: 'What the server sees leaves your machine on every call.'
}

export const isRemote = (t: Transport): boolean => t === 'sse' || t === 'http'

export const canSubmit = (name: string, v: FormValues): boolean =>
  name.trim().length > 0 &&
  (v.transport === 'stdio' ? v.command.trim().length > 0 : v.url.trim().length > 0)

const quoteArg = (a: string): string => {
  if (a && !/[\s'"]/.test(a)) return a
  if (!a.includes("'")) return `'${a}'`
  return `"${a.replace(/["\\]/g, '\\$&')}"`
}

export const joinArgs = (args: string[]): string => args.map(quoteArg).join(' ')

const ARG_PIECE = /'([^']*)'|"((?:\\.|[^"\\])*)"|(\s+)|([^\s'"]+|['"])/g

export function splitArgs(text: string): string[] {
  const out: string[] = []
  let cur: string | null = null
  for (const [, single, double, space, bare] of text.matchAll(ARG_PIECE)) {
    if (space !== undefined) {
      if (cur !== null) out.push(cur)
      cur = null
      continue
    }
    cur = (cur ?? '') + (single ?? double?.replace(/\\(["\\])/g, '$1') ?? bare)
  }
  if (cur !== null) out.push(cur)
  return out
}

export function buildConfig(v: FormValues): McpServerConfig {
  const pairs = Object.fromEntries(
    v.envRows.filter((r) => r.key.trim()).map((r) => [r.key.trim(), r.value])
  )
  const desc = v.description.trim() ? { description: v.description.trim() } : {}
  if (v.transport === 'stdio') {
    const a = splitArgs(v.args)
    return {
      type: 'stdio',
      command: v.command.trim(),
      ...(a.length ? { args: a } : {}),
      ...(Object.keys(pairs).length ? { env: pairs } : {}),
      ...desc
    }
  }
  return {
    type: v.transport,
    url: v.url.trim(),
    ...(Object.keys(pairs).length ? { headers: pairs } : {}),
    ...desc
  }
}

export function configFromEntry(e: McpCatalogEntry): McpServerConfig {
  const desc = e.desc ? { description: e.desc } : {}
  if (e.transport === 'stdio') {
    const a = splitArgs(e.args ?? '')
    return { type: 'stdio', command: (e.cmd ?? '').trim(), ...(a.length ? { args: a } : {}), ...desc }
  }
  return { type: e.transport, url: (e.url ?? '').trim(), ...desc }
}

export function seedBlank(): FormSeed {
  return {
    name: '',
    scope: 'local',
    editing: null,
    transport: 'stdio',
    command: '',
    args: '',
    url: '',
    description: '',
    envRows: []
  }
}

export function seedFromServer(s: McpServerFull): FormSeed {
  const base = { name: s.name, scope: s.scope, editing: s.name, description: s.config.description ?? '' }
  if (s.config.type === 'stdio') {
    return {
      ...base,
      transport: 'stdio',
      command: s.config.command,
      args: joinArgs(s.config.args ?? []),
      url: '',
      envRows: Object.entries(s.config.env ?? {}).map(([key, value]) => ({ key, value }))
    }
  }
  return {
    ...base,
    transport: s.config.type,
    command: '',
    args: '',
    url: s.config.url,
    envRows: Object.entries(s.config.headers ?? {}).map(([key, value]) => ({ key, value }))
  }
}

function secretRows(e: McpCatalogEntry): EnvRow[] {
  if (!e.secret) return []
  if (isRemote(e.transport)) return [{ key: 'Authorization', value: `Bearer \${${e.secret}}` }]
  return [{ key: e.secret, value: '' }]
}

export function seedFromEntry(e: McpCatalogEntry): FormSeed {
  return {
    name: e.id,
    scope: 'local',
    editing: null,
    transport: e.transport,
    command: e.cmd ?? '',
    args: e.args ?? '',
    url: e.url ?? '',
    description: e.desc ?? '',
    envRows: secretRows(e)
  }
}
