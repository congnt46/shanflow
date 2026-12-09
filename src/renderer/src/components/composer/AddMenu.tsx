// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'
import { capsOf, isExternalEngine } from '@shared/engines'
import { useStore } from '../../store'
import { Plus, Paperclip, Plug, SkillGlyph, ChevronRight, Folders as FoldersMark } from '../icons'
import { useDropdown } from './useDropdown'
import { useSessionMcp, type NewView, type SessionMcp } from './useSessionMcp'
import { useSessionSkills, type SessionSkills } from './useSessionSkills'
import { useEngineSkills, type EngineSkills } from './useEngineSkills'
import { EngineSkillPanel } from './EngineSkillPanel'
import { McpCount, McpPanel } from './McpPanel'
import { RosterMcpPanel } from './RosterMcpPanel'
import { useRosterMcp, type RosterMcp } from './useRosterMcp'
import { SkillPanel } from './SkillPanel'
import { PluginsLauncher } from './PluginsLauncher'
import { FoldersPanel, addedCount } from './FoldersPanel'
import { useFolders, type Folders } from './folders'
import { newViewEngine } from './engine-models'
import { activeCaps } from '../../store/context-window'
import type { PluginsTarget } from '../../store/slices/plugins'
import type { PillMenu } from './pill-menu'
import { trace } from '../lib/trace'
import { FactDot } from '../lib/FactDot'
import { chordAria, chordLabel } from '../lib/chords'

const log = trace('composer')

type AddChild = 'mcp' | 'skill' | 'dirs' | null

const sessionList = (mcp: SessionMcp): boolean => !mcp.ownsRoster && (!!mcp.activeId || mcp.atStart)

function McpLauncher({ mcp, roster, lit, onOpen }: { mcp: SessionMcp; roster: RosterMcp; lit: boolean; onOpen: () => void }) {
  if (!mcp.ownsRoster && !sessionList(mcp)) return null
  return (
    <button
      type="button"
      role="menuitem"
      className="add-opt"
      aria-haspopup="menu"
      aria-expanded={lit}
      data-tip={mcp.ownsRoster ? 'All projects' : 'This session'}
      onClick={onOpen}
    >
      <Plug className="ao-ic" />
      <span className="ao-t">MCP servers</span>
      <span className="ao-n">
        {mcp.ownsRoster ? (
          roster.roster && <McpCount mcp={roster} />
        ) : (
          <>
            <McpCount mcp={mcp} />
            {mcp.waiting > 0 && (
              <>
                <FactDot />
                {mcp.waiting} waiting
              </>
            )}
          </>
        )}
      </span>
      <ChevronRight className="ao-cv" />
    </button>
  )
}

function FoldersLauncher({ folders, lit, onOpen }: { folders: Folders; lit: boolean; onOpen: () => void }) {
  const n = addedCount(folders)
  return (
    <button
      type="button"
      role="menuitem"
      className="add-opt"
      aria-haspopup="menu"
      aria-expanded={lit}
      onClick={onOpen}
    >
      <FoldersMark className="ao-ic" />
      <span className="ao-t">Folders</span>
      {n && <span className="ao-n">{n}</span>}
      <ChevronRight className="ao-cv" />
    </button>
  )
}

type OpenPlugin = (target: PluginsTarget) => void

function McpFlyout({ mcp, roster, onManage, onPlugin }: { mcp: SessionMcp; roster: RosterMcp; onManage: (focus?: string) => void; onPlugin: OpenPlugin }) {
  if (mcp.ownsRoster) return <RosterMcpPanel mcp={roster} onManage={onManage} onPlugin={onPlugin} />
  return sessionList(mcp) ? <McpPanel mcp={mcp} onManage={onManage} onPlugin={onPlugin} /> : null
}

const hasSkills = (skills: SessionSkills, engine: EngineSkills): boolean =>
  engine.engine ? !!engine.skills?.length : (!!skills.activeId || skills.atStart) && (skills.skills?.length ?? 0) > 0

const skillsTip = (engine: EngineSkills): string | undefined => {
  if (!engine.engine) return 'This session'
  return engine.skills?.some((s) => s.readOnly) ? undefined : 'All projects'
}

function SkillsLauncher({ skills, engine, lit, onOpen }: { skills: SessionSkills; engine: EngineSkills; lit: boolean; onOpen: () => void }) {
  if (!hasSkills(skills, engine)) return null
  return (
    <button
      type="button"
      role="menuitem"
      className="add-opt"
      aria-haspopup="menu"
      aria-expanded={lit}
      data-tip={skillsTip(engine)}
      onClick={onOpen}
    >
      <SkillGlyph className="ao-ic" />
      <span className="ao-t">Skills</span>
      <span className="ao-n">{engine.engine ? engine.on : skills.active} on</span>
      <ChevronRight className="ao-cv" />
    </button>
  )
}

function SkillsFlyout({ skills, engine, onManage, onPlugin }: { skills: SessionSkills; engine: EngineSkills; onManage: () => void; onPlugin: OpenPlugin }) {
  if (!hasSkills(skills, engine)) return null
  return engine.engine ? (
    <EngineSkillPanel skills={engine} engine={engine.engine} onManage={onManage} onPlugin={onPlugin} />
  ) : (
    <SkillPanel skills={skills} onManage={onManage} onPlugin={onPlugin} />
  )
}

function useNewView(newProjectId: string | undefined): NewView | undefined {
  const engine = useStore((s) => (newProjectId ? newViewEngine(s) : undefined))
  const ready = useStore((s) => !!engine && (!isExternalEngine(engine) || s.engineAuth[engine]?.state === 'ready'))
  return newProjectId && engine && ready ? { projectId: newProjectId, engine } : undefined
}

export function AddMenu({
  pillMenu,
  setPillMenu,
  onAttach,
  newProjectId
}: {
  pillMenu: PillMenu
  setPillMenu: (fn: (m: PillMenu) => PillMenu) => void
  onAttach: () => void
  newProjectId?: string | undefined
}) {
  const open = pillMenu === 'add'
  const [addChild, setAddChild] = useState<AddChild>(null)
  const newView = useNewView(newProjectId)
  const newRoster = newView && capsOf(newView.engine).mcp === 'engine' ? newView : undefined
  const newSkills = newView && capsOf(newView.engine).skills === 'engine' ? newView : undefined
  const mcpNone = useStore((s) => (newProjectId ? capsOf(newViewEngine(s)) : activeCaps(s)).mcp === 'none')
  const mcp = useSessionMcp(open, newView)
  const roster = useRosterMcp(open && addChild === 'mcp' && mcp.ownsRoster, newRoster)
  const skills = useSessionSkills(open, newView?.engine === 'claude' ? newView.projectId : undefined)
  const engineSkills = useEngineSkills(open, newSkills)
  const folders = useFolders(mcp.activeId, newProjectId)
  const openSettings = useStore((s) => s.openSettings)
  const openPlugins = useStore((s) => s.openPlugins)
  const { triggerRef, style } = useDropdown(open, 304)

  useEffect(() => {
    if (!open) setAddChild(null)
  }, [open])
  useEffect(() => {
    setAddChild(null)
  }, [mcp.activeId])

  const drill = (child: Exclude<AddChild, null>): void => {
    log('add-menu', { pick: child, sid: mcp.activeId })
    setAddChild((c) => (c === child ? null : child))
  }
  const attach = (): void => {
    log('add-menu', { pick: 'attach', sid: mcp.activeId })
    onAttach()
    setPillMenu(() => null)
  }
  const manage = (go: () => void) => (): void => {
    setPillMenu(() => null)
    go()
  }
  const plugin = (target: PluginsTarget): void => manage(() => openPlugins(target))()

  return (
    <div className="pill-wrapper add-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="icon-btn add-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        data-tip="Add"
        aria-label="Add — attach files, folders, skills, MCP, plugins"
        onClick={() => setPillMenu((m) => (m === 'add' ? null : 'add'))}
      >
        <Plus />
      </button>
      {open &&
        style &&
        createPortal(
          <div className="add-portal" style={style}>
            <div className="pill-dropdown cmenu-add" role="menu" aria-label="Add">
              <button type="button" role="menuitem" className="add-opt" aria-keyshortcuts={chordAria('attach')} onClick={attach}>
                <Paperclip className="ao-ic" />
                <span className="ao-t">Attach files</span>
                <span className="ao-k">{chordLabel('attach')}</span>
              </button>
              <FoldersLauncher folders={folders} lit={addChild === 'dirs'} onOpen={() => drill('dirs')} />
              <SkillsLauncher skills={skills} engine={engineSkills} lit={addChild === 'skill'} onOpen={() => drill('skill')} />
              {!mcpNone && <McpLauncher mcp={mcp} roster={roster} lit={addChild === 'mcp'} onOpen={() => drill('mcp')} />}
              <PluginsLauncher open={open} onOpen={plugin} />
            </div>
            {addChild === 'dirs' && <FoldersPanel folders={folders} />}
            {addChild === 'mcp' && (
              <McpFlyout mcp={mcp} roster={roster} onManage={(focus) => manage(() => mcp.openManager(focus))()} onPlugin={plugin} />
            )}
            {addChild === 'skill' && (
              <SkillsFlyout skills={skills} engine={engineSkills} onManage={manage(() => openSettings(engineSkills.engine ? 'skillsapp' : 'skillsproj'))} onPlugin={plugin} />
            )}
          </div>,
          document.body
        )}
    </div>
  )
}
