// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { AgentEngine, PluginView } from '@shared/protocol'
import { useStore } from '../../store'
import { changedSinceOpen, pluginKey } from '../../store/slices/plugins'
import { FilterField } from '../lib/FilterField'
import { REACH, matches } from './plugin-copy'
import { PluginRow } from './PluginRow'
import type { PluginRosterState } from './usePluginRoster'

const FILTER_PAST = 6

export interface PluginListProps {
  engine: AgentEngine
  state: PluginRosterState
  focus?: string | undefined
  onInstall(): void
  onUninstall(p: PluginView): void
  onTrust(p: PluginView): void
  onOpenServer?: ((p: PluginView, server: string) => void) | undefined
}

const isFocus = (p: PluginView, focus: string | undefined): boolean => focus !== undefined && (p.id === focus || p.name === focus)

function Whole({ state, onInstall, canInstall }: Pick<PluginListProps, 'state' | 'onInstall'> & { canInstall: boolean }) {
  if (state.failed !== null)
    return (
      <div className="plg-whole">
        <b>Plugins couldn’t be loaded</b>
        <code>{state.failed}</code>
        <button type="button" className="btn" onClick={state.read}>
          Try again
        </button>
      </div>
    )
  if (!state.roster) return <div className="plg-whole reading">Reading plugins…</div>
  return (
    <div className="plg-whole">
      <b>No plugins installed</b>
      {canInstall && (
        <button type="button" className="btn" onClick={onInstall}>
          Install plugin
        </button>
      )}
    </div>
  )
}

export function PluginList({ engine, state, focus, onInstall, onUninstall, onTrust, onOpenServer }: PluginListProps) {
  const changes = useStore((s) => s.pluginChanges)
  const [q, setQ] = useState('')
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  const [marked, setMarked] = useState<string | undefined>()
  const landed = useRef<string | undefined>(undefined)
  const markets = state.roster?.marketplaces ?? []
  const all = markets.flatMap((m) => m.plugins)
  const canInstall = state.roster?.capabilities.catalog !== false

  useEffect(() => {
    const target = landed.current === focus ? undefined : all.find((p) => isFocus(p, focus))
    if (!target) return
    landed.current = focus
    setOpened((o) => new Set(o).add(target.id))
    setMarked(target.id)
    requestAnimationFrame(() => document.querySelector(`.plg[data-id="${CSS.escape(target.id)}"]`)?.scrollIntoView({ block: 'center' }))
  }, [state.roster, focus])
  useEffect(() => {
    if (!marked) return
    const t = setTimeout(() => setMarked(undefined), 1800)
    return () => clearTimeout(t)
  }, [marked])

  if (!state.roster || (all.length === 0 && !markets.some((m) => m.failure))) return <Whole state={state} onInstall={onInstall} canInstall={canInstall} />

  const toggle = (id: string): void =>
    setOpened((o) => {
      const next = new Set(o)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const needle = q.trim().toLowerCase()
  const groups = markets.map((m) => ({ ...m, plugins: m.plugins.filter((p) => matches(p, needle)) })).filter((m) => m.plugins.length > 0 || (m.failure && !needle))
  const canTrust = state.roster.capabilities.hookTrust

  return (
    <>
      <div className="plg-tools">
        {all.length > FILTER_PAST && (
          <FilterField icon placeholder="Filter plugins" aria-label="Filter plugins" value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ('')} />
        )}
        {canInstall && (
          <button type="button" className="btn" onClick={onInstall}>
            Install plugin
          </button>
        )}
      </div>
      <p className="plg-reach">{REACH}</p>
      {groups.length === 0 && <p className="plg-none">No plugins match “{q}”.</p>}
      {groups.map((m) => (
        <section key={m.name}>
          <div className="plg-grp-h">
            <b>{m.name}</b>
            {!m.failure && <span className="n">{m.plugins.length}</span>}
          </div>
          {m.failure && (
            <div className="plg-whole">
              <b>Couldn’t read {m.name}</b>
              <code>{m.failure}</code>
              <button type="button" className="btn" onClick={state.read}>
                Try again
              </button>
            </div>
          )}
          {m.plugins.map((p) => (
            <PluginRow
              key={p.id}
              p={p}
              opened={opened.has(p.id)}
              onOpen={() => toggle(p.id)}
              changed={changedSinceOpen(changes[pluginKey(engine, p.id)])}
              marked={marked === p.id}
              error={state.rowError[p.id]}
              acts={{
                setEnabled: (on) => state.setEnabled(p, on),
                uninstall: () => onUninstall(p),
                ...(canTrust ? { trust: () => onTrust(p) } : {}),
                ...(onOpenServer ? { openServer: (server: string) => onOpenServer(p, server) } : {})
              }}
            />
          ))}
        </section>
      ))}
    </>
  )
}
