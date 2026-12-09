// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { PluginOffer, PluginView } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/codex'
import { capsOf } from '@shared/engines'
import { useStore } from '../../store'
import type { PluginsTarget } from '../../store/slices/plugins'
import { Close, ENGINE_MARK } from '../icons'
import { ESC, ownKeyTip } from '../lib/keyHint'
import { isComposing } from '../lib/keyboard'
import { ModalShell } from '../lib/overlay/ModalShell'
import { PluginList } from './PluginList'
import { PluginPicker } from './PluginPicker'
import { type PluginAsk, PluginSheet, installAsk, trustAsk, uninstallAsk } from './PluginSheet'
import { reasonOf, usePluginRoster } from './usePluginRoster'

export function PluginsModal() {
  const target = useStore((s) => s.pluginsOpen)
  const projectId = useStore((s) => {
    const own = s.pluginsOpen?.sessionId ? s.sessions.find((x) => x.id === s.pluginsOpen?.sessionId)?.projectId : undefined
    return own ?? s.selectedProjectId ?? s.sessions.find((x) => x.id === s.activeId)?.projectId
  })
  if (!target || !projectId) return null
  return <Plugins key={`${target.engine}:${projectId}`} target={target} projectId={projectId} />
}

function Plugins({ target, projectId }: { target: PluginsTarget; projectId: string }) {
  const close = useStore((s) => s.closePlugins)
  const openMcp = useStore((s) => s.openMcp)
  const openSettings = useStore((s) => s.openSettings)
  const { engine, sessionId, back } = target
  const state = usePluginRoster(engine, projectId)
  const [mode, setMode] = useState<'list' | 'pick'>('list')
  const [ask, setAsk] = useState<PluginAsk | null>(null)
  const [focus, setFocus] = useState(target.focus)
  const [failures, setFailures] = useState<Record<string, string>>({})
  const [installing, setInstalling] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented || isComposing(e)) return
      e.preventDefault()
      if (mode === 'pick') return setMode('list')
      close()
      if (back) openSettings(back)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode, close, back])

  const confirm = (next: PluginAsk): void => setAsk({ ...next, run: () => (setAsk(null), next.run()) })

  const install = (o: PluginOffer): void =>
    confirm(
      installAsk(engine, o, () => {
        setInstalling(o.id)
        setFailures(({ [o.id]: _, ...rest }) => rest)
        state
          .install(o)
          .then(
            () => (setFocus(o.id), setMode('list')),
            (e: unknown) => setFailures((f) => ({ ...f, [o.id]: reasonOf(e) }))
          )
          .finally(() => setInstalling(null))
      })
    )

  const openServer =
    capsOf(engine).mcp !== 'none' && (sessionId || engine === 'claude')
      ? (p: PluginView, server: string): void => {
          close()
          openMcp({ mode: 'roster', ...(sessionId ? { sessionId } : {}), focus: engine === 'claude' ? `plugin:${p.name}:${server}` : server })
        }
      : undefined

  const Mark = ENGINE_MARK[engine]
  const count = state.roster?.marketplaces.reduce((n, m) => n + m.plugins.length, 0) ?? 0
  return (
    <ModalShell label={`${ENGINE_NAME[engine]} plugins`} onScrimClick={close} overlayClass="mcp-overlay" modalClass="mcp-modal plg-modal">
      <div className="modal-h mcp-h">
        <div className="mcp-htitle">
          <div className="eyebrow plg-eb">
            <Mark className="plg-mark" aria-hidden="true" />
            {ENGINE_NAME[engine]}
          </div>
          <h2>
            Plugins
            {count > 0 && <span className="plg-n">{count}</span>}
          </h2>
        </div>
        <button className="x" onClick={close} data-tip="Close" {...ownKeyTip(ESC)}>
          <Close />
        </button>
      </div>
      <div className="modal-body mcp-body plg-body">
        {mode === 'pick' ? (
          <PluginPicker engine={engine} projectId={projectId} failures={failures} installing={installing} onBack={() => setMode('list')} onInstall={install} />
        ) : (
          <PluginList
            engine={engine}
            state={state}
            focus={focus}
            onInstall={() => setMode('pick')}
            onUninstall={(p) => confirm(uninstallAsk(p, () => state.uninstall(p)))}
            onTrust={(p) => confirm(trustAsk(p, () => state.trust(p)))}
            onOpenServer={openServer}
          />
        )}
      </div>
      {ask && <PluginSheet ask={ask} onCancel={() => setAsk(null)} />}
    </ModalShell>
  )
}
