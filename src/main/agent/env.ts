// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SpawnOptions, SpawnedProcess } from '@anthropic-ai/claude-agent-sdk'
import { AUTO_COMPACT_DEFAULT_WINDOW } from '@shared/protocol'
import { logger } from '../platform/logger'
import { spawnProcessGroup } from '../platform/process-group'
import { version as appVersion } from '../../../package.json'

const elog = logger('agent/env')
let loggedBinary = false

export function claudeBinarySubpath(platform: NodeJS.Platform, arch: string): string {
  const exe = platform === 'win32' ? '.exe' : ''
  return `@anthropic-ai/claude-agent-sdk-${platform}-${arch}/claude${exe}`
}

export function resolveClaudeBinary(): string {
  const pkg = claudeBinarySubpath(process.platform, process.arch)
  const path = require.resolve(pkg).replace('app.asar', 'app.asar.unpacked')
  if (!loggedBinary) {
    loggedBinary = true
    elog.debug(`claude binary: ${path}`)
  }
  return path
}

const NODE_BIN_DIRS = ['/usr/local/bin', '/opt/homebrew/bin']

const CLIENT_SOURCE_HEADER = 'X-Client-Source: shanflow'
const SDK_CLIENT_APP = `shanflow/${appVersion}`

const REQUEST_TYPE_HEADER = 'X-CC-Request-Type'
export type SpawnRequestType =
  | 'main'
  | 'models'
  | 'mcp-status'
  | 'draft'
  | 'gloss'
  | 'recap'
  | 'classify'

const SESSION_NAME_HEADER = 'X-CC-Session-Name'
const SESSION_NAME_MAX = 80

function headerSafe(name: string): string {
  return name
    .replace(/[^\x20-\x7E]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SESSION_NAME_MAX)
}

const DEFAULT_AUTO_COMPACT_WINDOW = String(AUTO_COMPACT_DEFAULT_WINDOW)

const DEFAULT_MCP_TIMEOUT = '60000'

const BOOT_NETWORK_KILL_SWITCHES = {
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  DISABLE_AUTOUPDATER: '1',
  DISABLE_TELEMETRY: '1',
  DISABLE_ERROR_REPORTING: '1',
  DISABLE_GROWTHBOOK: '1'
}

const NATIVE_CROSS_SESSION_OFF = { CLAUDE_CODE_HARBOR_KITE: '0' }

const ENGINE_SCHEDULER_OFF = { CLAUDE_CODE_DISABLE_CRON: '1' }

const NOT_FROM_LOGIN_SHELL = /^(ANTHROPIC_|CLAUDE|PWD$|OLDPWD$|SHLVL$|_$)/

type LoginShellRead = () => Promise<NodeJS.ProcessEnv>

let loginShellEnv: NodeJS.ProcessEnv = {}
let readLoginShell: LoginShellRead | null = null
let loginShellReading: Promise<void> | null = null
let loginShellRead = true

export function adoptLoginShellEnv(read: LoginShellRead): Promise<void> {
  readLoginShell = read
  loginShellRead = false
  loginShellReading = null
  return loginShellEnvReady()
}

export function loginShellEnvReady(): Promise<void> {
  if (loginShellRead || !readLoginShell) return Promise.resolve()
  loginShellReading ??= readLoginShell().then((env) => {
    loginShellEnv = Object.fromEntries(Object.entries(env).filter(([key]) => !NOT_FROM_LOGIN_SHELL.test(key)))
    loginShellRead = env !== process.env
    loginShellReading = null
  })
  return loginShellReading
}

export function sdkSpawnEnv(
  extra?: Record<string, string>,
  requestType?: SpawnRequestType,
  sessionName?: string
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: DEFAULT_AUTO_COMPACT_WINDOW,
    MCP_TIMEOUT: DEFAULT_MCP_TIMEOUT,
    ...BOOT_NETWORK_KILL_SWITCHES,
    ...process.env,
    ...loginShellEnv,
    CLAUDE_AGENT_SDK_CLIENT_APP: SDK_CLIENT_APP,
    ...extra,
    ...NATIVE_CROSS_SESSION_OFF,
    ...ENGINE_SCHEDULER_OFF
  }
  delete env.__CFBundleIdentifier
  if (!extra?.CLAUDE_CODE_ENTRYPOINT) delete env.CLAUDE_CODE_ENTRYPOINT
  if (process.platform !== 'win32') {
    const dirs = env.PATH ? env.PATH.split(':').filter(Boolean) : []
    const missing = NODE_BIN_DIRS.filter((d) => !dirs.includes(d))
    if (missing.length) env.PATH = [...dirs, ...missing].join(':')
  }
  const marks = [CLIENT_SOURCE_HEADER]
  if (requestType) marks.push(`${REQUEST_TYPE_HEADER}: ${requestType}`)
  const safeName = sessionName ? headerSafe(sessionName) : ''
  if (safeName) marks.push(`${SESSION_NAME_HEADER}: ${safeName}`)
  const lines = env.ANTHROPIC_CUSTOM_HEADERS ? env.ANTHROPIC_CUSTOM_HEADERS.split('\n') : []
  for (const m of marks) if (!lines.includes(m)) lines.push(m)
  env.ANTHROPIC_CUSTOM_HEADERS = lines.join('\n')
  return env
}

export function makeClaudeSpawn(
  onStderr?: (data: string) => void
): (options: SpawnOptions) => SpawnedProcess {
  return (options) => {
    const { child, killTree } = spawnProcessGroup(options.command, options.args, {
      cwd: options.cwd,
      env: options.env,
      onStderr,
      signal: options.signal
    })
    child.kill = killTree as typeof child.kill
    return child
  }
}
