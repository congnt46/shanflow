// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { Project, Session } from '@shared/protocol'
import { ChevronDown } from '../icons'
import { useDisclosure } from './disclosure'
import { closeToButton, menuButtonKeys } from '../lib/menu-nav'

export function ScopeMenu({
  pool,
  projects,
  ticks,
  onChange
}: {
  pool: Session[]
  projects: Project[]
  ticks: string[]
  onChange: (projectIds: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const close = (): void => closeToButton(menuRef.current, btnRef.current, () => setOpen(false))
  useDisclosure(rootRef, open, () => setOpen(false))
  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus()
  }, [open])

  const projectName = (id: string): string => projects.find((p) => p.id === id)?.name ?? '—'
  const countByProject = new Map<string, number>()
  pool.forEach((s) => countByProject.set(s.projectId, (countByProject.get(s.projectId) ?? 0) + 1))

  const cur = ticks.length === 0 ? 'All projects' : ticks.length === 1 ? projectName(ticks[0]!) : `${ticks.length} projects`

  return (
    <div className={`dd scope-dd${open ? ' open' : ''}`} ref={rootRef}>
      <button
        ref={btnRef}
        className="dd-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        data-tip="Where to search"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="dd-cur">{cur}</span>
        <ChevronDown className="cv" />
      </button>
      {open && (
        <div
          ref={menuRef}
          className="dd-menu"
          role="menu"
          aria-label="Search scope"
          onKeyDown={(e) => menuButtonKeys(e, menuRef.current!, close)}
        >
          <button
            role="menuitemradio"
            aria-checked={ticks.length === 0}
            onClick={() => {
              onChange([])
              close()
            }}
          >
            All projects<span className="dd-n">{pool.length} sessions</span>
          </button>
          <div className="dd-sep" />
          {projects.map((p) => (
            <button
              key={p.id}
              role="menuitemcheckbox"
              aria-checked={ticks.includes(p.id)}
              onClick={() => onChange(ticks.includes(p.id) ? ticks.filter((x) => x !== p.id) : [...ticks, p.id])}
            >
              {p.name}
              <span className="dd-n">{countByProject.get(p.id) ?? 0}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
