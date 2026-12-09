// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { EngineScope } from '@shared/protocol'
import { capsOf, sessionEngine } from '@shared/engines'
import { useStore } from '../../store'
import { useSkillSwitches } from './useSkillSwitches'
import type { NewView } from './useSessionMcp'

export function useEngineSkills(open: boolean, newView?: NewView) {
  const sessionId = useStore((s) => s.activeId)
  const sessionOwn = useStore((s) => {
    const session = s.sessions.find((x) => x.id === s.activeId)
    return session && capsOf(sessionEngine(session)).skills === 'engine' ? sessionEngine(session) : undefined
  })
  const engine = newView?.engine ?? sessionOwn
  const scope: EngineScope | undefined = newView ? { engine: newView.engine, projectId: newView.projectId } : sessionOwn && sessionId ? sessionId : undefined
  const key = newView ? `${newView.engine}:${newView.projectId}` : typeof scope === 'string' ? scope : undefined
  const switches = useSkillSwitches(
    key,
    open,
    () => window.api.engineSkills(scope!),
    (path, on) => window.api.setEngineSkillEnabled(scope!, path, on)
  )
  return { engine, ...switches }
}

export type EngineSkills = ReturnType<typeof useEngineSkills>
