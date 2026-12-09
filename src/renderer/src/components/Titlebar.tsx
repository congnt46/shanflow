// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { offersRemote } from '@shared/engines'
import type { Session } from '@shared/protocol'
import { useStore, isDockShownView, type View } from '../store'
import { runFailed } from '../rail'
import { PanelIcon, SidebarIcon } from './icons'
import { AppMenuButton } from './titlebar/AppMenuButton'
import { AttentionRoster } from './titlebar/AttentionRoster'
import { NavPair } from './titlebar/NavPair'
import { ContextMeter } from './titlebar/ContextMeter'
import { ParentCrumb } from './titlebar/ParentCrumb'
import { ScheduledCrumb } from './titlebar/ScheduledCrumb'
import { RemoteControl } from './titlebar/RemoteControl'
import { RepeatChip, RunChip } from './titlebar/ScheduleChip'
import { UpdateLink } from './titlebar/UpdateLink'
import { SessionTitle } from './titlebar/SessionTitle'
import { TitlebarMessages } from './titlebar/TitlebarMessages'
import { WorkspaceSwitch } from './titlebar/WorkspaceSwitch'
import { keyTip } from './lib/chords'

const offersPhone = (view: View, session: Session | undefined): boolean =>
  view === 'session' && !!session && offersRemote(session)

const onWindows = (): boolean => window.api.platform === 'win32'

const VIEW_NAME: Partial<Record<View, string>> = { new: 'New session', history: 'History', schedules: 'Scheduled' }

function TitleText({ view }: { view: View }) {
  const name = VIEW_NAME[view]
  return name ? <>ShanFlow <span className="repo">— {name}</span></> : <>ShanFlow</>
}

function PlaceTitle({ view, session }: { view: View; session: Session | undefined }) {
  const onTaskPage = useStore((s) => s.view === 'schedules' && s.schedules.some((t) => t.id === s.scheduleTaskId))
  if (view === 'session' && session) return <SessionTitle session={session} />
  if (onTaskPage) return <ScheduledCrumb />
  return (
    <span className="tb-title-text">
      <TitleText view={view} />
    </span>
  )
}

export function Titlebar() {
  const view = useStore((s) => s.view)
  const toggleSideHidden = useStore((s) => s.toggleSideHidden)
  const railAuto = useStore((s) => s.railAuto)
  const sideShown = useStore((s) => !s.sideHidden)
  const sideAttn = useStore((s) => s.sideHidden && runFailed(s))
  const toggleSidebar = useStore((s) => s.toggleSidebar)
  const openCommandPalette = useStore((s) => s.openCommandPalette)

  const session = useStore((s) => s.sessions.find((x) => x.id === s.activeId))

  const showSidebarToggle = view !== 'firstrun'
  const showTools = view === 'session'
  const sideTip = `${sideShown ? 'Hide' : 'Show'} side panel`

  return (
    <div className={`titlebar drag${onWindows() ? ' win' : ''}`}>
      <div className="tb-left no-drag">
        {onWindows() && <AppMenuButton />}
        {showSidebarToggle && (
          <button className="tb-btn" aria-label="Toggle sidebar" data-tip="Toggle sidebar" {...keyTip('sidebar')} onClick={toggleSidebar}>
            <SidebarIcon />
          </button>
        )}
        {}
        {showSidebarToggle && (
          <>
            <WorkspaceSwitch />
            <NavPair />
          </>
        )}
      </div>
      <div className="tb-title">
        {offersPhone(view, session) && <RemoteControl />}
        <ParentCrumb />
        <RunChip />
        <PlaceTitle view={view} session={session} />
        <RepeatChip />
      </div>
      <div className="tb-right no-drag">
        <UpdateLink />
        {showTools && <ContextMeter />}
        {view !== 'firstrun' && <AttentionRoster />}
        <TitlebarMessages />
        {view !== 'firstrun' && (
          <button
            className="tb-btn cmd-btn"
            aria-label="Commands"
            data-tip="Commands"
            {...keyTip('palette')}
            onClick={() => openCommandPalette()}
          >
            Commands
          </button>
        )}
        {isDockShownView(view) && !railAuto && (
          <button
            className={`tb-btn tb-side${sideAttn ? ' attn' : ''}`}
            data-tip={sideTip}
            {...keyTip('sidePanel')}
            aria-label={sideTip}
            aria-expanded={sideShown}
            onClick={toggleSideHidden}
          >
            <PanelIcon />
          </button>
        )}
      </div>
    </div>
  )
}
