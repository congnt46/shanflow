// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { ModelId, Project } from '@shared/protocol'
import { useStore } from '../../store'
import { trace } from '../lib/trace'
import { SettingRow, Switch } from './controls'
import { PluginsRow } from './PluginsRow'
import { Facts } from '../lib/FactDot'

const api = window.api
const log = trace('settings')

function ConnectorsSwitch() {
  const [on, setOn] = useState(true)
  useEffect(() => {
    api.getSettings().then((s) => setOn(s.claudeAiConnectors !== false))
  }, [])
  const change = (next: boolean): void => {
    log('write', { scope: 'app', key: 'claudeAiConnectors', value: next })
    setOn(next)
    void api.saveSettings({ claudeAiConnectors: next })
  }
  return (
    <SettingRow
      label="Use claude.ai connectors"
      teach="Your claude.ai account’s connectors, in ShanFlow’s Claude sessions. Off affects ShanFlow only — terminal claude keeps them. Applies from each session’s next turn."
    >
      <Switch ariaLabel="Use claude.ai connectors" on={on} onChange={change} />
    </SettingRow>
  )
}

const serversLine = (list: string[] | null): string => (list ? list.join(' · ') || 'None yet' : '')

function McpServersRow({ project }: { project?: Project | undefined }) {
  const openMcp = useStore((s) => s.openMcp)
  const [names, setNames] = useState<{ projectId: string; list: string[] } | null>(null)
  const projectId = project?.id
  useEffect(() => {
    if (!projectId) return
    let stale = false
    api.listMcpServerConfigs(projectId).then((all) => {
      if (!stale) setNames({ projectId, list: all.filter((s) => s.scope === 'user').map((s) => s.name) })
    })
    return () => {
      stale = true
    }
  }, [projectId])
  const list = names && names.projectId === projectId ? names.list : null
  return (
    <div className="set-row cfg-row">
      <div className="info">
        <span className="lbl-row">
          <b>MCP servers</b>
        </span>
        <span>{project ? <Facts text={serversLine(list)} /> : '—'}</span>
      </div>
      <div className="ctl">
        <button type="button" className="btn sm" onClick={() => openMcp()}>
          Open ↗
        </button>
      </div>
    </div>
  )
}

function HelperModelRow() {
  const helperModel = useStore((s) => s.helperModel)
  const setHelperModel = useStore((s) => s.setHelperModel)
  const supportedModels = useStore((s) => s.supportedModels)
  return (
    <SettingRow
      label="Helper model"
      teach="The small, fast model behind the app’s own quick jobs — session titles and short summaries. It never writes files, and it runs on Claude whatever engine a session uses."
    >
      <select
        className="cascade-pick"
        value={helperModel}
        aria-label="Helper model"
        onChange={(e) => {
          log('write', { scope: 'app', key: 'helperModel', value: e.target.value })
          setHelperModel(e.target.value as ModelId)
        }}
      >
        {supportedModels
          .filter((m) => !m.value.includes(':'))
          .map((m) => (
            <option key={m.value} value={m.value}>
              {m.displayName}
            </option>
          ))}
      </select>
    </SettingRow>
  )
}

export function ClaudeTools({ project }: { project?: Project | undefined }) {
  return (
    <>
      <ConnectorsSwitch />
      <McpServersRow project={project} />
      <PluginsRow engine="claude" projectId={project?.id} active />
      <HelperModelRow />
    </>
  )
}
