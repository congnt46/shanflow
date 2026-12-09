// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import type { SettingsScope, SettingsTab } from '../store/types'
import { trace } from './lib/trace'
import { ModalShell } from './lib/overlay/ModalShell'
import { FilterField } from './lib/FilterField'
import { APP_TABS, PROJECT_TABS, TAB_TITLE } from './settings/options'
import { SettingsNav } from './settings/SettingsNav'
import { GeneralPanel } from './settings/GeneralPanel'
import { PrivacyPanel } from './settings/PrivacyPanel'
import { EnginesListPanel } from './settings/EnginesListPanel'
import { ClaudePanel } from './settings/ClaudePanel'
import { CodexPanel } from './settings/CodexPanel'
import { AntigravityPanel } from './settings/AntigravityPanel'
import { PermissionsPanel } from './settings/PermissionsPanel'
import { ShortcutsPanel } from './settings/ShortcutsPanel'
import { AppSkillsPanel } from './settings/AppSkillsPanel'
import { ProjectGeneralPanel } from './settings/ProjectGeneralPanel'
import { ProjectPermissionsPanel } from './settings/ProjectPermissionsPanel'
import { InstructionsPanel } from './settings/InstructionsPanel'
import { ProjectToolsPanel } from './settings/ProjectToolsPanel'
import { ProjectSkillsPanel } from './settings/ProjectSkillsPanel'
import { ProjectArchivedPanel } from './settings/ProjectArchivedPanel'
import { BrowserSettingsPanel } from './settings/BrowserSettingsPanel'
import { onFilterEscape } from './lib/overlay/escape'

const log = trace('settings')

const scopeOf = (tab: SettingsTab): SettingsScope => (PROJECT_TABS.includes(tab) ? 'project' : 'app')

const HOME_TAB: Record<SettingsScope, SettingsTab> = {
  app: 'general',
  project: 'project'
}

export function Settings() {
  const open = useStore((s) => s.settingsOpen)
  const close = useStore((s) => s.closeSettings)
  const project = useStore((s) => {
    const bySelected = s.projects.find((p) => p.id === s.selectedProjectId)
    if (bySelected) return bySelected
    const sess = s.sessions.find((x) => x.id === s.activeId)
    return s.projects.find((p) => p.id === sess?.projectId)
  })
  const usageData = useStore((s) => (s.analytics?.channel === 'dev' ? null : s.analytics))
  const agyReported = useStore((s) => !!s.engineAuth.antigravity)
  const archivedCount = useStore((s) =>
    s.archivedSessions.reduce((n, x) => n + (x.projectId === project?.id ? 1 : 0), 0)
  )

  const [tab, setTab] = useState<SettingsTab>('general')
  const [query, setQuery] = useState('')
  const [noHits, setNoHits] = useState(false)
  const mainRef = useRef<HTMLDivElement>(null)

  const settingsTab = useStore((s) => s.settingsTab)
  useEffect(() => {
    if (open) {
      setTab(settingsTab ?? 'general')
      setQuery('')
    }
  }, [open, settingsTab])

  const loadEngineAuth = useStore((s) => s.loadEngineAuth)
  const ensureSupportedModels = useStore((s) => s.ensureSupportedModels)
  useEffect(() => {
    if (!open) return
    void loadEngineAuth('read')
    void ensureSupportedModels()
  }, [open, loadEngineAuth, ensureSupportedModels])

  const wasOpen = useRef(false)
  useEffect(() => {
    if (open !== wasOpen.current) {
      wasOpen.current = open
      log(open ? 'open' : 'close', { tab: settingsTab ?? 'general' })
    }
  }, [open, settingsTab])

  const activeTab: SettingsTab = scopeOf(tab) === 'project' && !project ? 'general' : tab
  const scope = scopeOf(activeTab)

  useLayoutEffect(() => {
    const main = mainRef.current
    if (!main) return
    const panes = [...main.querySelectorAll<HTMLElement>('.pane')]
    const q = query.trim().toLowerCase()
    if (!q) {
      main.querySelectorAll<HTMLElement>('.set-row').forEach((r) => {
        r.style.display = ''
      })
      panes.forEach((p) => {
        p.hidden = p.dataset.pane !== activeTab
      })
      setNoHits(false)
      return
    }
    let total = 0
    panes.forEach((p) => {
      let hits = 0
      p.querySelectorAll<HTMLElement>('.set-row').forEach((row) => {
        const teach = [...row.querySelectorAll<HTMLElement>('[data-tip]')]
          .map((t) => t.dataset.tip)
          .join(' ')
        const hit = `${row.textContent} ${teach}`.toLowerCase().includes(q)
        row.style.display = hit ? '' : 'none'
        if (hit) hits++
      })
      p.hidden = hits === 0
      total += hits
    })
    setNoHits(total === 0)
    main.scrollTop = 0
  }, [query, activeTab, scope, open])

  if (!open) return null

  const show = (t: SettingsTab): void => {
    setQuery('')
    setTab(t)
    useStore.setState({ settingsTab: t })
  }

  const goScope = (sc: SettingsScope): void => {
    log('scope', { to: sc })
    show(HOME_TAB[sc])
  }

  const goTab = (t: SettingsTab): void => {
    log('tab', { to: t, scope })
    show(t)
  }

  const appTabs = APP_TABS.filter((t) => (t === 'privacy' ? usageData : t === 'antigravity' ? agyReported : true))
  const tabs = scope === 'app' ? appTabs : PROJECT_TABS

  const pane = (id: SettingsTab, children: React.JSX.Element): React.JSX.Element => (
    <div key={id} className="pane" data-pane={id} hidden={id !== activeTab}>
      <div className="pane-title lbl">{TAB_TITLE[id]}</div>
      {children}
    </div>
  )

  return (
    <ModalShell
      label={`Settings — ${scope} scope`}
      onScrimClick={close}
      modalClass={`settings-modal${query.trim() ? ' searching' : ''}`}
    >
      <div className="modal-head">
        <b>Settings</b>
        <div className="seg scope-seg" role="group" aria-label="Settings scope">
          <button className={scope === 'app' ? 'on' : ''} onClick={() => goScope('app')}>
            App
          </button>
          <button
            className={scope === 'project' ? 'on' : ''}
            disabled={!project}
            data-tip={project ? undefined : 'No project open'}
            onClick={() => goScope('project')}
          >
            Project
          </button>
        </div>
        {scope === 'project' && project && (
          <span className="scope" data-tip={project.path}>
            {project.name}
          </span>
        )}
        <button className="x-btn" aria-label="Close" data-tip="Close" onClick={close}>
          ✕
        </button>
      </div>

      <div className="modal-body">
        <nav className="modal-nav">
          <FilterField
            className="nav-search"
            placeholder="Search settings"
            aria-label={`Search ${scope} settings`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onFilterEscape(query, () => setQuery(''))}
          />
          <SettingsNav tabs={tabs} activeTab={activeTab} onTab={goTab} archivedCount={archivedCount} />
        </nav>

        <div className="modal-main" ref={mainRef}>
          {scope === 'app' && (
            <>
              {pane('general', <GeneralPanel />)}
              {usageData && pane('privacy', <PrivacyPanel status={usageData} />)}
              {pane('engines', <EnginesListPanel onOpen={goTab} active={activeTab === 'engines'} />)}
              {pane('claude', <ClaudePanel project={project} active={activeTab === 'claude'} />)}
              {pane('codex', <CodexPanel project={project} active={activeTab === 'codex'} />)}
              {agyReported && pane('antigravity', <AntigravityPanel active={activeTab === 'antigravity'} />)}
              {pane('permissions', <PermissionsPanel />)}
              {pane('skillsapp', <AppSkillsPanel project={project} active={activeTab === 'skillsapp'} />)}
              {pane('shortcuts', <ShortcutsPanel active={activeTab === 'shortcuts'} />)}
            </>
          )}
          {scope === 'project' && project && (
            <>
              {pane('project', <ProjectGeneralPanel project={project} />)}
              {pane('projpermissions', <ProjectPermissionsPanel project={project} />)}
              {pane('projinstructions', <InstructionsPanel project={project} />)}
              {pane('projtools', <ProjectToolsPanel project={project} active={activeTab === 'projtools'} />)}
              {pane('skillsproj', <ProjectSkillsPanel project={project} />)}
              {pane('browserproj', <BrowserSettingsPanel project={project} />)}
              {pane('archivedproj', <ProjectArchivedPanel project={project} />)}
            </>
          )}
          {noHits && (
            <div className="no-hits">
              No settings match “{query.trim()}” in this scope — try another scope.
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  )
}
