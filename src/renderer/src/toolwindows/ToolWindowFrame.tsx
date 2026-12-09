// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import type { InAppPlacement, ToolScope, ToolWindowTool } from '@shared/protocol'
import { SurfaceHead, type SurfaceHeadBack } from '../components/lib/placement/SurfaceHead'
import type { PlacementWaiting } from '../components/lib/placement/PlacementSwitcher'
import type { PlacementMode } from '../components/lib/placement/mode'

export const TOOL_NAME: Record<ToolWindowTool, string> = {
  files: 'Files',
  changes: 'Changes',
  terminal: 'Terminal',
  browser: 'Browser',
  tasks: 'Background tasks'
}

export function ToolWindowFrame({
  tool,
  scope,
  title,
  lead,
  aside,
  offered,
  waiting,
  actions,
  back,
  beforeBack,
  children
}: {
  tool: ToolWindowTool
  scope: ToolScope | null
  title?: ReactNode
  lead?: ReactNode
  aside?: ReactNode
  offered: InAppPlacement[]
  waiting?: PlacementWaiting | undefined
  actions?: ReactNode
  back?: SurfaceHeadBack | undefined
  beforeBack?: () => Promise<void>
  children: ReactNode
}): React.JSX.Element {
  const toMain = (m: PlacementMode): void => {
    if (m === 'window' || m === 'popover' || m === 'bottom' || !scope) return
    const place = (): void => void window.api.placeTool(tool, scope, m)
    if (beforeBack) void beforeBack().then(place)
    else place()
  }
  const main = (
    <>
      <SurfaceHead
        dock
        title={
          <>
            {lead}
            <span className="tw-title">{title ?? TOOL_NAME[tool]}</span>
          </>
        }
        actions={actions}
        placement="window"
        allowedModes={[...offered, 'window']}
        onPlacement={toMain}
        back={back}
        switcherLabel={`${TOOL_NAME[tool]} placement`}
        waiting={waiting}
      />
      <div className="tw-body">{children}</div>
    </>
  )
  return (
    <div className={aside ? 'tw-frame has-aside' : 'tw-frame'} data-tool={tool}>
      {aside ? (
        <>
          <div className="tw-aside">{aside}</div>
          <div className="tw-main">{main}</div>
        </>
      ) : (
        main
      )}
    </div>
  )
}
