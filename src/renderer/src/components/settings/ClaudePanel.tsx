// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import { AUTO_COMPACT_DEFAULT_AT, type ModelId, type Project, type ThinkingMode } from '@shared/protocol'
import { useStore } from '../../store'
import { claudeNeedsSetUp, claudeSignedOut } from '../../store/sign-in-state'
import { trace } from '../lib/trace'
import { engineModels } from '../composer/engine-models'
import { listedModel } from '../lib/model-label'
import { EFFORT_OPTIONS } from './options'
import { CEILING_STOPS, fmtCeiling } from './ceiling'
import { CascadeSelect, SetGroup, SettingRow, Switch } from './controls'
import { ClaudeTools } from './ClaudeTools'
import { EngineHead, useClaudeAccount } from './EngineStatus'
import { OutputStyleRow } from './OutputStyleRow'
import { FactDot } from '../lib/FactDot'
import { Row } from './CodexRows'

const log = trace('settings')

export const CLAUDE_EFFORT_TEACH =
  'Reasoning depth per turn, on Claude’s own rungs. Max and Ultra, which run workflows, are picked per run in the composer.'

function write<T>(key: string, value: T, apply: (v: T) => void): void {
  log('write', { scope: 'app', key, value })
  apply(value)
}

function AccountRows() {
  const claude = useStore((s) => s.account.claude)
  const signedOut = useStore(claudeSignedOut)
  const setUp = useStore(claudeNeedsSetUp)
  const openSignIn = useStore((s) => s.openSignIn)
  return (
    <>
      {signedOut ? (
        <SettingRow
          label="Account"
          teach="Sign in with your Claude plan through Claude Code, or with the API, billed per use."
        >
          <button type="button" className="btn sm" onClick={() => openSignIn('settings')}>
            {setUp ? 'Set up…' : 'Sign in…'}
          </button>
        </SettingRow>
      ) : (
        <Row
          label="Account"
          teach="Your Anthropic account — the plan behind the Claude models. Claude Code keeps the login, so signing out signs out every Claude Code tool. Manage it at claude.ai."
          ctl={
            <>
              <span className="prov-state">{claude?.email ?? '—'}</span>
              <button type="button" className="btn sm" onClick={() => openSignIn('settings', { engine: 'claude', signOut: true })}>
                Sign out…
              </button>
            </>
          }
        />
      )}
      <SettingRow label="Version" teach="Claude’s engine ships inside ShanFlow and stays in sync with it.">
        <span className="prov-state">
          bundled
          {claude?.version && (
            <>
              <FactDot />
              {claude.version}
            </>
          )}
        </span>
      </SettingRow>
    </>
  )
}

function NewSessionRows() {
  const model = useStore((s) => s.model)
  const setModel = useStore((s) => s.setModel)
  const thinking = useStore((s) => s.thinking)
  const setThinking = useStore((s) => s.setThinking)
  const supportedModels = useStore((s) => s.supportedModels)
  return (
    <SetGroup label="New sessions">
      <SettingRow label="Model" teach="New Claude sessions start on this, unless a project overrides it.">
        <select
          className="cascade-pick"
          value={listedModel(model, supportedModels)}
          aria-label="Default model"
          onChange={(e) => write('model', e.target.value as ModelId, setModel)}
        >
          {engineModels(supportedModels, 'claude').map((m) => (
            <option key={m.value} value={m.value}>
              {m.displayName}
            </option>
          ))}
        </select>
      </SettingRow>
      <SettingRow label="Effort" teach={CLAUDE_EFFORT_TEACH}>
        <select
          className="cascade-pick"
          value={thinking}
          aria-label="Default effort"
          onChange={(e) => write('thinking', e.target.value as ThinkingMode, setThinking)}
        >
          {EFFORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </SettingRow>
      <OutputStyleRow />
    </SetGroup>
  )
}

function CompactionRows() {
  const autoCompactCeiling = useStore((s) => s.autoCompactCeiling)
  const setAutoCompactCeiling = useStore((s) => s.setAutoCompactCeiling)
  const autoCompactIdle = useStore((s) => s.autoCompactIdle)
  const setAutoCompactIdle = useStore((s) => s.setAutoCompactIdle)
  return (
    <SetGroup label="Compaction">
      <SettingRow
        label="Auto-compact threshold"
        teach="Where a 1M session compacts — the number is the fire point. Tighter = cheaper turns; looser = more retained context at a higher per-turn cost. Applies to 1M models."
      >
        <CascadeSelect
          ariaLabel="Auto-compact threshold"
          value={autoCompactCeiling ? String(autoCompactCeiling) : ''}
          inheritLabel={`Default (~${fmtCeiling(AUTO_COMPACT_DEFAULT_AT)})`}
          options={CEILING_STOPS.map((n) => ({ value: String(n), label: fmtCeiling(n) }))}
          onChange={(v) => write('autoCompactCeiling', v ? Number(v) : 0, setAutoCompactCeiling)}
        />
      </SettingRow>
      <SettingRow
        label="Auto-compact idle sessions"
        teach="Summarizes idle sessions so the next send re-writes fewer tokens cold."
        consq="Discards detail to shrink idle sessions — and runs without asking."
      >
        <Switch
          ariaLabel="Auto-compact idle sessions"
          on={autoCompactIdle}
          onChange={(v) => write('autoCompactIdle', v, setAutoCompactIdle)}
        />
      </SettingRow>
    </SetGroup>
  )
}

export function ClaudePanel({ project, active }: { project?: Project | undefined; active: boolean }) {
  useClaudeAccount(active)
  const setSupportedModels = useStore((s) => s.setSupportedModels)
  useEffect(() => {
    if (active)
      window.api
        .recheckClaudeModels()
        .then((m) => m.length > 0 && setSupportedModels(m))
        .catch(() => {})
  }, [active, setSupportedModels])
  return (
    <>
      <EngineHead engine="claude" />
      <AccountRows />
      <NewSessionRows />
      <CompactionRows />
      <SetGroup label="Tools">
        <ClaudeTools project={project} />
      </SetGroup>
    </>
  )
}
