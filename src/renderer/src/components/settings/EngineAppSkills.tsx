// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Fragment } from 'react'
import type { EngineSkill, ExternalEngine } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/engines'
import { useSkillSwitches } from '../composer/useSkillSwitches'
import { SideLbl, Switch } from './controls'
import { EngLbl } from './engine-controls'

const SCOPE_LABEL: Record<EngineSkill['scope'], string> = { user: 'Personal', system: 'Built-in', admin: 'Organization', repo: 'Project' }

const groupOf = (s: EngineSkill): string => (s.plugin ? `Plugin — ${s.plugin}` : SCOPE_LABEL[s.scope])

export function EngineAppSkills({ engine, active }: { engine: ExternalEngine; active: boolean }) {
  const sw = useSkillSwitches(
    active ? engine : undefined,
    active,
    () => window.api.appEngineSkills(engine),
    (path, on) => window.api.setAppEngineSkillEnabled(engine, path, on)
  )
  const list = sw.skills ?? []
  const groups = [...new Set(list.map(groupOf))]
  return (
    <>
      <EngLbl engine={engine} text={`${ENGINE_NAME[engine]} sessions`} {...(list.some((s) => !s.readOnly) ? { sub: 'applies to every project' } : {})} />
      {sw.skills && list.length === 0 && (
        <div className="set-row cfg-row">
          <div className="info">
            <b>No skills yet</b>
          </div>
          <div className="ctl" />
        </div>
      )}
      {groups.map((g) => (
        <Fragment key={g}>
          <SideLbl>{g}</SideLbl>
          {list
            .filter((s) => groupOf(s) === g)
            .map((s) => (
              <div className="set-row skill-row" key={s.path} data-tip={s.description}>
                <div className="info">
                  <b>{s.name}</b>
                  {sw.unsaved === s.path && <span role="alert">not saved</span>}
                </div>
                {s.readOnly ? (
                  <div className="ctl" />
                ) : (
                  <div className="ctl">
                    <Switch ariaLabel={s.name} on={sw.isOn(s)} onChange={() => sw.toggle(s)} />
                  </div>
                )}
              </div>
            ))}
        </Fragment>
      ))}
    </>
  )
}
