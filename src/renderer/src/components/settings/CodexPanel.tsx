// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { EngineAuth, EngineState, Project } from '@shared/protocol'
import { useStore } from '../../store'
import { NOT_ENDORSED } from '../engines/engine-copy'
import { useEngineRecheck } from '../newsession/EngineNotice'
import { CascadeNote } from './controls'
import { EngineHead } from './EngineStatus'
import { AccountRow, DownloadRow, InstallRows, SignInRow, StatusRow, VersionRow } from './CodexRows'
import { CodexDefaults } from './CodexDefaults'

const SIGN_IN_STATES: ReadonlySet<EngineState> = new Set(['signed-out', 'rejected'])

function LeadRow({ auth }: { auth: EngineAuth | undefined }) {
  if (auth?.state === 'ready') return <AccountRow auth={auth} />
  if (auth && SIGN_IN_STATES.has(auth.state)) return <SignInRow />
  return <StatusRow auth={auth} />
}

export function CodexPanel({ project, active }: { project?: Project | undefined; active: boolean }) {
  const auth = useStore((s) => s.engineAuth.codex)
  const loadEngineAuth = useStore((s) => s.loadEngineAuth)
  useEffect(() => {
    if (active) void loadEngineAuth(undefined, 'codex')
  }, [loadEngineAuth, active])
  useEngineRecheck(true, active)

  if (auth?.state === 'missing') {
    return (
      <>
        <EngineHead engine="codex" />
        <InstallRows auth={auth} />
      </>
    )
  }
  return (
    <>
      <EngineHead engine="codex" />
      <LeadRow auth={auth} />
      {auth && <DownloadRow auth={auth} />}
      {auth && <VersionRow auth={auth} />}
      <CodexDefaults project={project} active={active} />
      <CascadeNote>{NOT_ENDORSED}</CascadeNote>
    </>
  )
}
