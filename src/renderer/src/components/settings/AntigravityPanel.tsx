// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { EngineState, ModelId, ThinkingMode } from '@shared/protocol'
import { AGY_DEFAULT_MODEL, AGY_DEFAULT_THINKING } from '@shared/antigravity'
import { capsOf } from '@shared/engines'
import { useStore } from '../../store'
import { engineModels } from '../composer/engine-models'
import { listedModel } from '../lib/model-label'
import { trace } from '../lib/trace'
import { useEngineRecheck } from '../newsession/EngineNotice'
import { CascadeNote, SetGroup, SettingRow } from './controls'
import { EFFORT_OPTIONS } from './options'
import { EngineHead } from './EngineStatus'
import { withCurrent } from './engine-controls'
import { AgyCliRow, AgyStatusRow, SignInRow } from './AntigravityRows'

const log = trace('settings')

const STATUS_STATES: ReadonlySet<EngineState> = new Set(['unknown', 'unsupported', 'cant-start', 'missing', 'signed-out'])

const EFFORTS = EFFORT_OPTIONS.filter((o) => capsOf('antigravity').efforts.includes(o.value))

function NewSessionRows() {
  const model = useStore((s) => s.antigravityModel ?? AGY_DEFAULT_MODEL)
  const setModel = useStore((s) => s.setAntigravityModel)
  const thinking = useStore((s) => s.antigravityThinking ?? AGY_DEFAULT_THINKING)
  const setThinking = useStore((s) => s.setAntigravityThinking)
  const supportedModels = useStore((s) => s.supportedModels)
  const models = engineModels(supportedModels, 'antigravity').map((m) => ({ value: m.value, label: m.displayName }))
  const value = listedModel(model, supportedModels)
  return (
    <SetGroup label="New sessions">
      <SettingRow label="Model" teach="New Antigravity sessions start on this, unless a project overrides it. The list is Gemini’s own.">
        <select
          className="cascade-pick"
          value={value}
          aria-label="Antigravity default model"
          onChange={(e) => {
            log('write', { scope: 'app', key: 'antigravityModel', value: e.target.value })
            setModel(e.target.value as ModelId)
          }}
        >
          {withCurrent(models, value).map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </SettingRow>
      <SettingRow label="Effort" teach="Reasoning depth per turn for new Antigravity sessions, unless a project overrides it.">
        <select
          className="cascade-pick"
          value={thinking}
          aria-label="Antigravity default effort"
          onChange={(e) => {
            log('write', { scope: 'app', key: 'antigravityThinking', value: e.target.value })
            setThinking(e.target.value as ThinkingMode)
          }}
        >
          {EFFORTS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </SettingRow>
    </SetGroup>
  )
}

export function AntigravityPanel({ active }: { active: boolean }) {
  const auth = useStore((s) => s.engineAuth.antigravity)
  const loadEngineAuth = useStore((s) => s.loadEngineAuth)
  useEffect(() => {
    if (active) void loadEngineAuth(undefined, 'antigravity')
  }, [loadEngineAuth, active])
  useEngineRecheck(false, active)
  if (!auth) return null
  return (
    <>
      <EngineHead engine="antigravity" />
      {STATUS_STATES.has(auth.state) && <AgyStatusRow auth={auth} />}
      <SignInRow auth={auth} />
      <AgyCliRow auth={auth} />
      <NewSessionRows />
      <CascadeNote>ShanFlow isn’t made or endorsed by Google.</CascadeNote>
    </>
  )
}
