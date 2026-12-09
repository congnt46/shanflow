// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { AgentEngine, EngineSkill } from '@shared/protocol'
import type { PluginsTarget } from '../../store/slices/plugins'
import { PluginSource } from '../plugins/PluginSource'
import { CapCard, CapFoot, CapRow, CapSearch, matches, useCapCard } from './CapList'
import type { EngineSkills } from './useEngineSkills'

const TAG: Partial<Record<EngineSkill['scope'], string>> = { repo: 'project', system: 'built-in', admin: 'organization' }

export function EngineSkillPanel({
  skills,
  engine,
  onManage,
  onPlugin
}: {
  skills: EngineSkills
  engine: AgentEngine
  onManage: () => void
  onPlugin(target: PluginsTarget): void
}) {
  const [query, setQuery] = useState('')
  const card = useCapCard()
  const { peek, show, hide } = card
  const list = skills.skills ?? []
  const shown = list.filter((s) => matches(query, s.name, s.description))
  const peeked = list.find((s) => s.path === peek?.key)
  const fixed = list.some((s) => s.readOnly)
  return (
    <div className="pill-dropdown add-panel cmenu-skill" role="group" aria-label="Skills">
      <div className="cap-head">
        <span className="cap-title">Skills</span>
        <span className="cap-cnt">{skills.on} on</span>
      </div>
      <CapSearch value={query} placeholder="Filter skills…" label="Filter skills" onChange={setQuery} />
      <div className="cap-list" onMouseLeave={hide}>
        {shown.map((s) => (
          <CapRow
            key={s.path}
            on={skills.isOn(s)}
            name={s.name}
            prov={s.plugin ? 'plugin' : TAG[s.scope]}
            fixed={s.readOnly}
            onToggle={s.readOnly ? undefined : () => skills.toggle(s)}
            onPeek={show(s.path)}
          >
            {skills.unsaved === s.path && (
              <span className="st-word" role="alert">
                not saved
              </span>
            )}
          </CapRow>
        ))}
        {shown.length === 0 && <div className="cap-empty">No skills match.</div>}
      </div>
      <CapFoot note={{ text: fixed ? 'always on' : 'applies to every project' }} link="All skills ↗" onLink={onManage} />
      {peek && peeked && (
        <CapCard
          detail={{
            name: peeked.name,
            kind: 'skill',
            desc: peeked.description,
            src: peeked.plugin ? <PluginSource engine={engine} focus={peeked.plugin} onOpen={onPlugin} /> : peeked.path
          }}
          top={peek.top}
          card={card}
        />
      )}
    </div>
  )
}
