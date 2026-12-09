// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { AgentEngine } from '@shared/protocol'
import { useShallow } from 'zustand/react/shallow'
import { ENGINE_IDS, ENGINE_NAME, isExternalEngine } from '@shared/engines'
import type { State } from '../../store/types'
import { useStore } from '../../store'
import { ENGINE_MARK } from '../icons/engine'
import { CascadeNote } from './controls'
import { EngStatus, useClaudeAccount } from './EngineStatus'

const listed = (s: State): AgentEngine[] => ENGINE_IDS.filter((e) => e === 'claude' || e === 'codex' || (isExternalEngine(e) && !!s.engineAuth[e]))

function EngineRow({ engine, onOpen }: { engine: AgentEngine; onOpen: (e: AgentEngine) => void }) {
  const Mark = ENGINE_MARK[engine]
  return (
    <div
      className="set-row engine-row"
      role="button"
      tabIndex={0}
      onClick={() => onOpen(engine)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        onOpen(engine)
      }}
    >
      <Mark aria-hidden />
      <div className="info">
        <b>{ENGINE_NAME[engine]}</b>
      </div>
      <div className="ctl">
        <EngStatus engine={engine} />
      </div>
      <svg className="chev" viewBox="0 0 10 10" strokeWidth="1.5" aria-hidden>
        <path d="M3 1.5L7 5l-4 3.5" />
      </svg>
    </div>
  )
}

export function EnginesListPanel({ onOpen, active }: { onOpen: (e: AgentEngine) => void; active: boolean }) {
  const loadEngineAuth = useStore((s) => s.loadEngineAuth)
  useEffect(() => {
    if (active) void loadEngineAuth('read')
  }, [active, loadEngineAuth])
  useClaudeAccount(active)
  const engines = useStore(useShallow(listed))
  return (
    <>
      {engines.map((e) => (
        <EngineRow key={e} engine={e} onOpen={onOpen} />
      ))}
      <CascadeNote>A session picks its engine when you start it, and keeps it.</CascadeNote>
    </>
  )
}
