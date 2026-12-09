// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { TerminalInfo } from '@shared/protocol'
import { RenameableName } from '../../lib/RenameableName'
import { exitLabel } from './termHosts'
import { Facts } from '../../lib/FactDot'
import { WorktreeTag } from './WorktreeTag'

export function TermTitle({ info, onRename }: { info: TerminalInfo; onRename: (name: string) => void }): React.JSX.Element {
  const { exit } = info
  const crashed = exit != null && exit.code != null && exit.code !== 0
  return (
    <>
      <RenameableName
        name={info.name}
        editTitle="Rename terminal"
        onCommit={onRename}
        after={<WorktreeTag name={info.worktree} bare={info.worktree === info.name} />}
      />
      {exit && (
        <span className="td-out">
          <span className={`exit-tag${crashed ? ' crash' : ''}`}>
            <Facts text={exitLabel(exit.code)} />
          </span>
        </span>
      )}
    </>
  )
}
