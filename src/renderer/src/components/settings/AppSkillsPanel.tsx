// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { Project } from '@shared/protocol'
import { useStore } from '../../store'
import type { SkillInfo } from '../../store/types'
import { fromPalette, pluginSkills } from '../../store/skills'
import { rosterOf } from '../../store/slices/plugins'
import { usePluginRead } from '../plugins/usePluginRoster'
import { ResetLink, SideLbl } from './controls'
import { useShallow } from 'zustand/react/shallow'
import { capsOf } from '@shared/engines'
import { offeredExternal } from '../composer/engine-models'
import { EngLbl } from './engine-controls'
import { EngineAppSkills } from './EngineAppSkills'

function SkillGroup({ label, list }: { label: string; list: SkillInfo[] }) {
  if (list.length === 0) return null
  return (
    <>
      <SideLbl>{label}</SideLbl>
      {list.map((s) => (
        <div className="set-row skill-row" key={s.name} data-tip={s.description}>
          <div className="info">
            <b>{s.plugin ? s.name.slice(s.plugin.length + 1) : s.name}</b>
          </div>
          <div className="ctl" />
        </div>
      ))}
    </>
  )
}

export function AppSkillsPanel({ project, active }: { project: Project | undefined; active: boolean }) {
  const engines = useStore(useShallow((s) => offeredExternal(s).filter((e) => capsOf(e).skills === 'engine')))
  const showEngines = engines.length > 0
  const openSettings = useStore((s) => s.openSettings)
  const [user, setUser] = useState<SkillInfo[] | null>(null)
  const plugins = pluginSkills(rosterOf(usePluginRead('claude', project?.id, active)))

  useEffect(() => {
    if (active) void window.api.listUserSkills().then((items) => setUser(fromPalette(items)))
  }, [active])

  const pluginNames = [...new Set(plugins.flatMap((s) => (s.plugin ? [s.plugin] : [])))]
  return (
    <>
      {showEngines && <EngLbl engine="claude" text="Claude sessions" />}
      {project && (
        <div className="set-row">
          <div className="info">
            <b>Skill focus</b>
          </div>
          <div className="ctl">
            <ResetLink label="Choose per project ↗" onClick={() => openSettings('skillsproj')} />
          </div>
        </div>
      )}
      {user && user.length === 0 && plugins.length === 0 && (
        <div className="set-row cfg-row">
          <div className="info">
            <b>No skills yet</b>
            <span>~/.claude/skills</span>
          </div>
          <div className="ctl" />
        </div>
      )}
      <SkillGroup label="Personal — ~/.claude/skills" list={user ?? []} />
      {pluginNames.map((name) => (
        <SkillGroup key={name} label={`Plugin — ${name}`} list={plugins.filter((s) => s.plugin === name)} />
      ))}
      {engines.map((e) => (
        <EngineAppSkills key={e} engine={e} active={active} />
      ))}
    </>
  )
}
