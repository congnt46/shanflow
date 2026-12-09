// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { IsolationSetup } from '@shared/protocol'
import { useStore, projectsForWorkspace } from '../store'
import { useComposer } from './composer/useComposer'
import { ComposerView } from './composer/ComposerView'
import { newViewEngine } from './composer/engine-models'
import { useEngineRecheck } from './newsession/EngineNotice'
import { EngineTiles } from './newsession/EngineTiles'
import { ProjectMenu } from './newsession/ProjectMenu'
import { SetupStrip } from './newsession/SetupStrip'
import { useWhereFit } from './newsession/where-fit'
import { Starters } from './newsession/Starters'
import { onFolderDrop } from './newsession/folder-drop'
import { PLAYGROUND_ID } from '../store/playground'
import { trace } from './lib/trace'
import { keyText } from './lib/chords'

const log = trace('app')

export function NewSession() {
  const [isolation, setIsolation] = useState<IsolationSetup | null>(null)
  const allProjects = useStore((s) => s.projects)
  const activeWorkspaceId = useStore((s) => s.activeWorkspaceId)
  const selectedProjectId = useStore((s) => s.selectedProjectId)
  const selectProject = useStore((s) => s.selectProject)
  const addProject = useStore((s) => s.addProject)
  const firstRun = useStore((s) => s.firstRun)
  const playground = useStore((s) => s.playgroundPicked)
  const pickPlayground = useStore((s) => s.pickPlayground)
  const projects = projectsForWorkspace(allProjects, activeWorkspaceId)

  const selected = playground ? undefined : (projects.find((p) => p.id === selectedProjectId) ?? projects[0])

  const engine = useStore(newViewEngine)
  const cx = useComposer({ projectId: playground ? PLAYGROUND_ID : (selected?.id ?? ''), isolation: selected ? isolation : null, engine })
  const sendStarter = (text: string): void => {
    cx.rich.current?.setValue(text)
    cx.onSend()
  }

  const warmNewSession = useStore((s) => s.warmNewSession)
  const selectedId = selected?.id
  const newMode = useStore((s) => s.newOpts.permissionMode)
  useEffect(() => {
    if (selectedId && engine === 'claude') warmNewSession(selectedId)
  }, [selectedId, engine, newMode, warmNewSession])
  const ensureSupportedModels = useStore((s) => s.ensureSupportedModels)
  useEffect(() => {
    void ensureSupportedModels()
  }, [ensureSupportedModels])
  const loadEngineAuth = useStore((s) => s.loadEngineAuth)
  useEffect(() => {
    void loadEngineAuth('read')
  }, [loadEngineAuth])
  useEngineRecheck(false)
  const whereRef = useRef<HTMLDivElement>(null)
  useWhereFit(whereRef)

  return (
    <div className="landing" onDrop={onFolderDrop}>
      <div className="ns-hero">
        <h1>What should we build?</h1>
      </div>

      <EngineTiles />

      <div className="ns-wrap">
        <div className="where-row" role="group" aria-label="Where this session runs" ref={whereRef}>
          <ProjectMenu
            projects={projects}
            selected={selected}
            firstRun={firstRun}
            playgroundPicked={playground}
            onPick={(id) => {
              useStore.setState({ newPlace: null })
              selectProject(id)
            }}
            onPickPlayground={pickPlayground}
            onAdd={() => (log('add-project'), addProject())}
          />
          {firstRun && playground && (
            <button className="ghost own-folder" data-tip="Or drop a folder on this window" onClick={() => void addProject()}>
              Choose your own folder…
            </button>
          )}
          {selected && (
            <SetupStrip
              projectId={selected.id}
              projectName={selected.name}
              projectPath={selected.path}
              taskText={cx.text}
              onIsolation={setIsolation}
            />
          )}
        </div>

        <ComposerView cx={cx} />

        {}
        {firstRun && !cx.text ? <Starters path={selected?.path ?? null} onSend={sendStarter} /> : <UnderHints />}
      </div>
    </div>
  )
}

function UnderHints() {
  return (
    <div className="ns-under-hints">
      <span>
        <span className="key">@</span> reference a file
      </span>
      <span>
        <span className="key">/</span> run a command
      </span>
      <span>
        <span className="key">{keyText({ key: 'Enter', shift: true })}</span> new line
      </span>
    </div>
  )
}
