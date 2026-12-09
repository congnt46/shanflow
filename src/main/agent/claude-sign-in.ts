// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { accessSync, constants } from 'fs'
import { homedir } from 'os'
import { delimiter, join } from 'path'
import type { ClaudeSignIn, ClaudeSignInFailure, ClaudeSignInOutcome } from '@shared/protocol'
import { logger } from '../platform/logger'
import { signInCommand, signInEndLine } from './claude-code-terminal'
import { resolveClaudeBinary, sdkSpawnEnv } from './env'

const log = logger('claude-sign-in')
const STATUS_TIMEOUT_MS = 15_000

export function readClaudeSignIn(): Promise<ClaudeSignIn | null> {
  return new Promise((resolve) => {
    execFile(resolveClaudeBinary(), ['auth', 'status', '--json'], { env: sdkSpawnEnv(), timeout: STATUS_TIMEOUT_MS, windowsHide: true }, (_err, stdout) => {
      try {
        const s = JSON.parse(stdout) as { loggedIn?: boolean; email?: string }
        resolve({ signedIn: s.loggedIn === true, claudeCode: claudeCodeInstalled(), ...(s.email ? { email: s.email } : {}) })
      } catch {
        log.warn(`auth status unreadable: ${stdout.slice(0, 120)}`)
        resolve(null)
      }
    })
  })
}

function runLogout(): Promise<void> {
  return new Promise((resolve) => {
    execFile(resolveClaudeBinary(), ['auth', 'logout'], { env: sdkSpawnEnv(), timeout: STATUS_TIMEOUT_MS, windowsHide: true }, (err) => {
      if (err) log.warn(`auth logout failed (exit ${err.code ?? 'none'})`)
      resolve()
    })
  })
}

const CLI_NAMES = process.platform === 'win32' ? ['claude.exe', 'claude.cmd'] : ['claude']

export function claudeCodePath(env: NodeJS.ProcessEnv = sdkSpawnEnv()): string | undefined {
  const dirs = [...pathDirs(env), join(homedir(), '.local', 'bin'), join(homedir(), '.claude', 'local')]
  return dirs.flatMap((dir) => CLI_NAMES.map((name) => join(dir, name))).find(runnable)
}

const pathDirs = (env: NodeJS.ProcessEnv): string[] => (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean)

export const claudeCodeInstalled = (env?: NodeJS.ProcessEnv): boolean => claudeCodePath(env) !== undefined

function runnable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK)
    return true
  } catch {
    return false
  }
}

const FAILURES: ReadonlyArray<[RegExp, ClaudeSignInFailure]> = [
  [/account is on hold/i, 'on-hold'],
  [/managed settings/i, 'managed'],
  [/exchange authorization code/i, 'exchange'],
  [/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed|network|getaddrinfo|socket hang up/i, 'network']
]

export function classifySignInFailure(stderr: string): Extract<ClaudeSignInOutcome, { reason: ClaudeSignInFailure }> {
  const message = stderr.trim().split('\n').filter(Boolean).join(' ') || 'Login failed'
  const reason = FAILURES.find(([re]) => re.test(message))?.[1] ?? 'other'
  const url = reason === 'on-hold' ? /appeal:\s*(https:\/\/\S+)/.exec(message)?.[1] : undefined
  return { ok: false, reason, message, ...(url ? { url } : {}) }
}

export function manualLinkIn(stdout: string): string | null {
  return /(?:visit|Sign in at):\s*(https:\/\/\S+)/.exec(stdout)?.[1] ?? null
}

export class ConsoleSignIn {
  private child: ChildProcessWithoutNullStreams | null = null
  private stdout = ''
  private cancelled = false

  public start(): Promise<ClaudeSignInOutcome> {
    this.cancel()
    this.cancelled = false
    this.stdout = ''
    let stderr = ''
    const child = spawn(resolveClaudeBinary(), ['auth', 'login', '--console'], { env: sdkSpawnEnv(), windowsHide: true })
    this.child = child
    child.stdout.on('data', (d: Buffer) => (this.stdout += d.toString()))
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()))
    return new Promise((resolve) => {
      const end = (code: number | null): void => {
        if (this.child === child) this.child = null
        if (code === 0) return resolve({ ok: true })
        if (this.cancelled) return resolve({ ok: false, cancelled: true })
        log.warn(`console sign-in failed (exit ${code}): ${stderr.trim().slice(0, 300)}`)
        resolve(classifySignInFailure(stderr))
      }
      child.on('error', (e) => {
        stderr += e.message
        end(null)
      })
      child.on('exit', end)
    })
  }

  public link(): string | null {
    return manualLinkIn(this.stdout)
  }

  public submitCode(code: string): void {
    this.child?.stdin.write(`${code.trim()}\n`)
  }

  public cancel(): void {
    if (!this.child) return
    this.cancelled = true
    this.child.kill()
  }
}

export class ClaudeSignInService {
  private readonly console = new ConsoleSignIn()
  private signedIn: boolean | undefined
  private email: string | undefined
  private installing = false

  public constructor(
    private readonly forgetAccount: () => void,
    private readonly signedOut: () => void = () => undefined,
    private readonly saved: () => { email?: string | undefined } | undefined = () => undefined
  ) {}

  public async status(recheck?: 'read'): Promise<ClaudeSignIn | null> {
    const saved = this.saved()
    if (recheck === 'read' && saved) return { signedIn: true, claudeCode: claudeCodeInstalled(), ...(saved.email ? { email: saved.email } : {}) }
    const s = await readClaudeSignIn()
    if (s) this.seen(s.signedIn, s.email)
    return s
  }

  public async signOut(): Promise<boolean> {
    await runLogout()
    const out = (await this.status())?.signedIn === false
    log.info(`sign out: ${out ? 'signed out' : 'still signed in'}`)
    if (out) this.signedOut()
    return out
  }

  public async startConsole(): Promise<ClaudeSignInOutcome> {
    const outcome = await this.console.start()
    if (outcome.ok) this.seen(true)
    return outcome
  }

  public link(): string | null {
    return this.console.link()
  }

  public submitCode(code: string): void {
    this.console.submitCode(code)
  }

  public cancel(): void {
    this.console.cancel()
  }

  public terminalCommand(): { file: string; args: string[] } {
    const found = claudeCodePath()
    this.installing = found === undefined
    return signInCommand(found)
  }

  public terminalEnded(end: { code: number | null; closed: boolean }): void {
    const line = signInEndLine(end, this.installing, claudeCodeInstalled())
    if (line) (end.closed ? log.info : log.warn)(line)
  }

  public claudeCodeFound(): boolean {
    return claudeCodeInstalled()
  }

  private seen(signedIn: boolean, email?: string): void {
    const known = this.email ?? this.saved()?.email
    const switched = email !== undefined && known !== undefined && email !== known
    if (signedIn ? this.signedIn === false || switched : this.signedIn !== false) this.forgetAccount()
    this.signedIn = signedIn
    this.email = signedIn ? (email ?? this.email) : undefined
  }
}
