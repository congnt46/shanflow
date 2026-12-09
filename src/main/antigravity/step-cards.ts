// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename, dirname, isAbsolute, relative } from 'node:path'
import type { ActionCard, ActionStatus, ChangeType, FileChange, SentMark } from '@shared/protocol'
import { lineDiff } from '@shared/line-diff'
import { appToolName, browserCard, busCard, codeReviewCard, computerCard, isBrowserCall, isBusCodeReview, isBusSend, isBusWrapUp, isComputerCall, isTerminalCall, terminalCard, wrapUpCard, type AppMcpCall } from '../app-mcp-cards'
import { BROWSER_SERVER, CODEX_BUS_SERVER, COMPUTER_SERVER, DIAGRAM_APP_SERVER, OWN_BUS_SERVER, TERMINAL_SERVER } from '../app-mcp-names'
import { classify, label, summarize } from '../tool-format'
import { isShellEgress, needsConfirm, shellDanger } from '../tool-danger'
import type { ToolRef } from './step-types'

const APP_SERVERS: ReadonlySet<string> = new Set([CODEX_BUS_SERVER, OWN_BUS_SERVER, BROWSER_SERVER, TERMINAL_SERVER, DIAGRAM_APP_SERVER, COMPUTER_SERVER])
const PROMPT_CHARS = 160

export interface ToolOutcome {
  status: ActionStatus
  resultLabel?: string | undefined
  output?: string | undefined
  replace?: true | undefined
  diff?: FileChange | undefined
  imagePath?: string | undefined
  sent?: SentMark | undefined
  images?: string[] | undefined
}

const ARG_KEYS: Record<string, readonly string[]> = {
  path: ['file_path', 'AbsolutePath', 'TargetFile'],
  dir: ['directory_path', 'DirectoryPath', 'SearchPath', 'SearchDirectory'],
  query: ['query', 'Query', 'Pattern'],
  command: ['command_line', 'CommandLine'],
  url: ['url', 'Url'],
  prompt: ['prompt', 'Prompt'],
  role: ['Role', 'role', 'TypeName']
}

export function arg(tool: ToolRef, key: keyof typeof ARG_KEYS): string {
  for (const k of ARG_KEYS[key] ?? []) {
    const v = tool.args[k]
    if (typeof v === 'string') return v
  }
  return ''
}

const clip = (text: string): string => {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > PROMPT_CHARS ? `${flat.slice(0, PROMPT_CHARS - 1)}…` : flat
}

function named(id: string, tool: string, subtitle: string, extra: Partial<ActionCard> = {}): ActionCard {
  return { id, kind: classify(tool), name: label(tool), tool, subtitle, destructive: false, status: 'running', ...extra }
}

export function toolCard(id: string, tool: ToolRef, text = ''): ActionCard {
  if (tool.serverName) return mcpCard(id, tool)
  switch (tool.name) {
    case 'view_file':
      return named(id, 'Read', summarize('Read', { file_path: arg(tool, 'path') }))
    case 'list_directory':
      return named(id, 'Glob', arg(tool, 'dir'))
    case 'search_directory':
      return named(id, 'Grep', summarize('Grep', { pattern: arg(tool, 'query'), path: arg(tool, 'dir') }))
    case 'find_file':
      return named(id, 'Glob', summarize('Glob', { pattern: arg(tool, 'query') }))
    case 'create_file':
    case 'edit_file':
      return fileCard(id, tool)
    case 'run_command':
      return commandCard(id, tool)
    default:
      return otherCard(id, tool, text)
  }
}

function otherCard(id: string, tool: ToolRef, text: string): ActionCard {
  switch (tool.name) {
    case 'search_web': {
      const domain = typeof tool.args.domain === 'string' && tool.args.domain ? ` site:${tool.args.domain}` : ''
      return named(id, 'WebSearch', `${arg(tool, 'query')}${domain}`, { egress: true })
    }
    case 'read_url_content':
      return named(id, 'WebFetch', arg(tool, 'url'), { egress: true })
    case 'generate_image':
      return { ...named(id, 'ImageGeneration', clip(arg(tool, 'prompt'))), kind: 'other', name: 'Image' }
    case 'invoke_subagent':
      return named(id, 'Agent', arg(tool, 'role') || 'Sub-agent')
    case 'skill_lookup':
    case 'lookup_skill':
      return named(id, 'Skill', skillNames(skillArg(tool.args)))
    default:
      return { id, kind: 'other', name: tool.name, tool: tool.name, subtitle: text, destructive: false, status: 'running' }
  }
}

const skillArg = (a: Record<string, unknown>): unknown =>
  a.requested_skill_names ?? a.skill_names ?? a.names ?? a.skill_name ?? a.skill ?? a.name

function skillNames(v: unknown): string {
  if (Array.isArray(v)) return v.map(String).join(', ')
  return typeof v === 'string' ? v.replace(/[[\]'"]/g, '').trim() : 'skill'
}

function fileCard(id: string, tool: ToolRef): ActionCard {
  const name = tool.name === 'create_file' ? 'Write' : 'Edit'
  return named(id, name, summarize(name, { file_path: arg(tool, 'path') }))
}

function commandCard(id: string, tool: ToolRef): ActionCard {
  const command = arg(tool, 'command')
  return named(id, 'Bash', summarize('Bash', { command }), {
    detail: command,
    destructive: needsConfirm(shellDanger(command)),
    ...(isShellEgress(command) ? { egress: true } : {})
  })
}

function mcpCard(id: string, tool: ToolRef): ActionCard {
  const server = tool.serverName ?? ''
  const call: AppMcpCall = { id, server, tool: tool.name, args: tool.args, status: 'running' }
  if (isBusSend(call)) return busCard(call)
  if (isBusWrapUp(call)) return wrapUpCard(call)
  if (isBusCodeReview(call)) return codeReviewCard(call)
  if (isBrowserCall(call)) return browserCard(call)
  if (isTerminalCall(call)) return terminalCard(call)
  if (isComputerCall(call)) return computerCard(call)
  if (server === DIAGRAM_APP_SERVER) return named(id, `mcp__diagram__${tool.name}`, 'mermaid')
  const name = APP_SERVERS.has(server) ? appToolName(call) : `mcp__${server}__${tool.name}`
  return { id, kind: 'other', name: tool.name, tool: name, subtitle: `${server} · ${tool.name}`, destructive: false, status: 'running' }
}

export const isAppServer = (server: string | undefined): boolean => !!server && APP_SERVERS.has(server)

export function fileChangeOf(absPath: string, cwd: string, changeType: ChangeType, body: Omit<FileChange, 'path' | 'fileName' | 'dir' | 'changeType'>): FileChange {
  const path = isAbsolute(absPath) && cwd ? relative(cwd, absPath) : absPath
  const dir = dirname(path)
  return { path, fileName: basename(path), dir: dir === '.' ? '' : `${dir}/`, changeType, ...body }
}

export function decidedDiff(tool: ToolRef, cwd: string): FileChange {
  const text = (k: string): string => (typeof tool.args[k] === 'string' ? (tool.args[k] as string) : '')
  const create = tool.name === 'create_file'
  const diff = create ? lineDiff('', text('CodeContent')) : lineDiff(text('TargetContent'), text('ReplacementContent'))
  const { hunks, additions, deletions, truncated } = diff
  return fileChangeOf(arg(tool, 'path'), cwd, create ? 'A' : 'M', { hunks, additions, deletions, ...(truncated ? { truncated } : {}) })
}
