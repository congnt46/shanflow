// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ENGINE_NAME, newerThanTestedNote } from '@shared/codex'
import type { AgentEngine, EngineAuth, EngineBinaryInfo, EngineBinarySource, EngineDownload, EngineState, ExternalEngine } from '@shared/protocol'

export const BLOCKING_STATES: ReadonlySet<EngineState> = new Set(['signed-out', 'rejected', 'missing', 'unsupported', 'cant-start'])

export const STATUS_WORD: Record<EngineState, string> = {
  'ready': 'Ready',
  'unknown': 'Not checked yet',
  'signed-out': 'Not signed in',
  'rejected': 'Sign-in rejected',
  'missing': 'Not installed',
  'unsupported': 'Unsupported version',
  'cant-start': 'Can’t start'
}

export const ENGINE_NEEDS: Record<AgentEngine, string> = {
  codex: 'Works with a free ChatGPT account',
  claude: 'Needs a Claude Pro or Max plan',
  antigravity: 'Works with a Google account'
}

export const CANT_START_DETAIL = 'Codex couldn’t start. Check again in a minute.'

export const RESTART_PENDING = 'Applies when the running Codex turns finish.'

export const ENV_NOTE = 'CCUI_CODEX_BIN is set, so it wins over this choice.'



export const DISCLOSURES: readonly string[] = [
  'Codex runs on your own Codex login in ~/.codex, shared with the Codex app and CLI. Codex refreshes that login itself and may rewrite it there.',
  'Codex sends your requests, including the files and command output it reads, to OpenAI under that login, identified as ShanFlow.',
  'Codex keeps MCP sign-ins and ShanFlow’s Codex threads, including forks and archived ones, in ~/.codex, where the Codex app and CLI can see them. Turning a Codex MCP server or app off, or always allowing one of its tools, is saved in your Codex config (~/.codex/config.toml), so the Codex app and CLI follow it too.'
]

export const REPLY_PLACEHOLDER: Record<AgentEngine, string> = {
  claude: 'Reply to Claude…',
  codex: 'Reply to Codex…',
  antigravity: 'Reply to Antigravity…'
}

export const ANSWER_LABEL: Record<AgentEngine, string> = {
  claude: 'Claude’s answer',
  codex: 'Codex’s answer',
  antigravity: 'Antigravity’s answer'
}

const overloadTitle = (engine: AgentEngine): string => `${ENGINE_NAME[engine]}’s servers are overloaded — please retry`

export const OVERLOAD_TITLE: Record<AgentEngine, string> = {
  claude: overloadTitle('claude'),
  codex: overloadTitle('codex'),
  antigravity: overloadTitle('antigravity')
}

export const OPENAI_TERMS_URL = 'https://openai.com/policies/'
export const OPENAI_PRIVACY_URL = 'https://openai.com/policies/privacy-policy/'

export const NOT_ENDORSED = 'ShanFlow isn’t made or endorsed by OpenAI.'

export const CODEX_LOGIN_CMD = 'codex login'
export const CODEX_INSTALL_URL = 'https://github.com/openai/codex#quickstart'

export const CODEX_PRIVACY_SENT = 'Your prompts, and the files and command output Codex reads.'
export const CODEX_PRIVACY_TEACH = 'Under your Codex login. ShanFlow turns off Codex’s own usage reports.'

export const AGY_INSTALL_URL = 'https://antigravity.google/docs/ide/extensions/acp/'
export const AGY_LOGIN_CMD = 'agy acp --login'

export const BUTTON = {
  check: 'Check again',
  checking: 'Checking…',
  choose: 'Choose…',
  automatic: 'Use automatic',
  settings: 'Open settings'
} as const

const SOURCE_LABEL: Record<EngineBinarySource, string> = {
  'env': 'CCUI_CODEX_BIN',
  'setting': 'chosen here',
  'codex-app': 'Codex app',
  'path': 'PATH',
  'managed': 'downloaded by ShanFlow'
}

export function canDownload(auth: EngineAuth): boolean {
  return auth.download?.usable === true
}

export const DOWNLOAD_TEACH =
  'OpenAI’s Codex, the version ShanFlow is tested with. ShanFlow keeps it in its own folder and uses it only while yours is missing or too old.'

const downloadMb = (bytes: number): number => Math.round(bytes / 1_048_576)

export function downloadLine(d: EngineDownload): string {
  const mb = `${downloadMb(d.bytes)} MB`
  if (d.installing) return 'Installing…'
  if (d.received !== undefined) return `${Math.floor((d.received * 100) / d.bytes)}% of ${mb}`
  return d.error ?? mb
}

export function loginCmd(auth: EngineAuth): { cmd: string; shown: string } {
  if (auth.binary?.source !== 'managed') return { cmd: 'codex login', shown: 'codex login' }
  return { cmd: `"${auth.binary.path}" login`, shown: '…/codex login' }
}

export interface EngineBanner {
  word: string
  message: string
  action: 'check' | 'settings' | 'signIn' | 'newKey'
}

export const SIGNED_OUT_BANNER = { word: 'Signed out', message: '— sign in to continue.' } as const

export const USE_ANOTHER_KEY = 'Use a different key'

export const KEY_REJECTED_BANNER: EngineBanner = {
  word: 'API key turned down',
  message: '— use a different key to continue.',
  action: 'newKey'
}

function missingReason(auth: EngineAuth): string {
  if (!auth.detail) return `Install Codex (the Codex app, or the Codex CLI ${auth.supportedVersions}), or choose where it is.`
  return auth.binary?.source === 'env'
    ? `No Codex CLI at ${auth.detail}, where CCUI_CODEX_BIN points. Point it at Codex, or unset it.`
    : `No Codex CLI at ${auth.detail}. Choose another, or use automatic.`
}

export function reasonFor(auth: EngineAuth): string | undefined {
  switch (auth.state) {
    case 'missing':
      return missingReason(auth)
    case 'unsupported':
      return `${['Found Codex', auth.detail, auth.binary && `at ${auth.binary.path}`].filter(Boolean).join(' ')}. This build supports Codex ${auth.supportedVersions}.`
    case 'cant-start':
      return CANT_START_DETAIL
    default:
      return undefined
  }
}

export function bannerFor(auth: EngineAuth): EngineBanner | undefined {
  switch (auth.state) {
    case 'signed-out':
    case 'rejected':
      return { ...SIGNED_OUT_BANNER, action: 'signIn' }
    case 'missing':
      return {
        word: 'Codex not found',
        message: canDownload(auth) ? '— download it in Settings → Engines.' : '— install it, or choose it in Settings → Engines.',
        action: 'settings'
      }
    case 'unsupported':
      return {
        word: auth.detail ? `Codex ${auth.detail} unsupported` : 'Codex version unsupported',
        message: `— this build needs ${auth.supportedVersions}.${canDownload(auth) ? ` Download ${auth.download?.version} in Settings → Engines.` : ''}`,
        action: 'settings'
      }
    case 'cant-start':
      return { word: 'Codex can’t start', message: '— check again in a minute.', action: 'check' }
    default:
      return undefined
  }
}

export function binaryLine(binary: EngineBinaryInfo): string {
  return [binary.version, SOURCE_LABEL[binary.source]].filter(Boolean).join(' · ')
}

export function newerThanTestedLine(auth: EngineAuth): string | undefined {
  const { binary } = auth
  if (!binary?.testedMax || !binary.skew || binary.skew < 1 || auth.state === 'unsupported') return undefined
  return `${newerThanTestedNote(binary.version, binary.testedMax)} It should work. If something breaks, this may be why.`
}

export function checkKindFor(state: EngineState | undefined, engine: ExternalEngine): 'read' | 'restart' {
  return state === 'ready' && engine === 'codex' ? 'read' : 'restart'
}
