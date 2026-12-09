// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import { useStore } from '../../store'
import { turnRunning } from '../../store/session-status'
import type { AgentEngine, McpServerInfo, McpServerStatus, PluginRoster } from '@shared/protocol'
import { capsOf } from '@shared/engines'
import { activeCaps } from '../../store/context-window'
import { rosterOf } from '../../store/slices/plugins'
import { trace } from '../lib/trace'
import { undecided } from '../mcp/McpServerState'
import { usePluginRead } from '../plugins/usePluginRoster'
import { PLAYGROUND_ID } from '../../store/playground'

const log = trace('composer')

export type McpHealth = 'ok' | 'fail' | 'auth' | 'pending' | 'next' | 'checking'

const HEALTH: Partial<Record<McpServerStatus['status'], McpHealth>> = {
  connected: 'ok',
  failed: 'fail',
  'needs-auth': 'auth'
}

type Status = Record<string, McpServerStatus>

const probed = new Map<string, { at: number; status: Status }>()

function useMcpProbe(open: boolean, projectId: string | undefined, running: boolean) {
  const [status, setStatus] = useState<Status>(() => (projectId && probed.get(projectId)?.status) || {})
  const [probing, setProbing] = useState(false)

  useEffect(() => {
    if (running && projectId) probed.delete(projectId)
  }, [running, projectId])

  useEffect(() => {
    if (!open || !projectId) return
    const last = probed.get(projectId)
    if (last && Date.now() - last.at < 15_000) {
      setStatus(last.status)
      return
    }
    setProbing(true)
    window.api.mcpProbe(projectId).then((list) => {
      const next = Object.fromEntries(list.map((s) => [s.name, s]))
      probed.set(projectId, { at: Date.now(), status: next })
      setStatus(next)
      setProbing(false)
    })
  }, [open, projectId])

  return { status, setStatus, probing }
}

function usePending(activeId: string | null, running: boolean) {
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    setPending(new Set())
  }, [activeId])
  useEffect(() => {
    if (running) setPending(new Set())
  }, [running])
  const mark = (names: string[], on: boolean): void =>
    setPending((prev) => {
      const next = new Set(prev)
      for (const n of names) {
        if (on) next.add(n)
        else next.delete(n)
      }
      return next
    })
  return { pending, mark }
}

function useLive(open: boolean, activeId: string | null, skip: boolean): Status | null {
  const [live, setLive] = useState<Status | null>(null)
  useEffect(() => setLive(null), [activeId])
  useEffect(() => {
    if (!open || !activeId || skip) return
    let stale = false
    window.api.mcpStatus(activeId).then((list) => {
      if (!stale) setLive(list ? Object.fromEntries(list.map((s) => [s.name, s])) : null)
    })
    return () => {
      stale = true
    }
  }, [open, activeId, skip])
  return live
}

export type SessionServer = McpServerInfo & { plugin?: string }

function pluginServers(roster: PluginRoster | undefined): SessionServer[] {
  const on = (roster?.marketplaces ?? []).flatMap((m) => m.plugins).filter((p) => p.enabled)
  return on.flatMap((p) =>
    p.parts
      .filter((x) => x.kind === 'mcpServers')
      .map((x) => ({ name: `plugin:${p.name}:${x.name}`, type: 'stdio', scope: 'user' as const, projectDisabled: false, plugin: p.name }))
  )
}

function useServers(projectId: string | undefined): McpServerInfo[] {
  const [servers, setServers] = useState<McpServerInfo[]>([])
  useEffect(() => {
    if (!projectId || projectId === PLAYGROUND_ID) {
      setServers([])
      return
    }
    window.api.listMcpServers(projectId).then(
      (list) => {
        const seen = new Set<string>()
        setServers(list.filter((s) => (seen.has(s.name) ? false : (seen.add(s.name), true))))
      },
      (err) => log.warn('mcp-list-failed', { projectId, err: String(err) })
    )
  }, [projectId])
  return servers
}

export interface NewView {
  projectId: string
  engine: AgentEngine
}

export function useSessionMcp(open: boolean, newView?: NewView) {
  const activeId = useStore((s) => s.activeId)
  const atStart = newView?.engine === 'claude'
  const newProjectId = atStart ? newView.projectId : undefined
  const mcp = useStore((s) => activeCaps(s).mcp)
  const ownsRoster = mcp === 'engine' || (newView !== undefined && capsOf(newView.engine).mcp === 'engine')
  const mcpNone = (newView ? capsOf(newView.engine).mcp : mcp) === 'none'
  const probes = !ownsRoster && mcp === 'claude-disk'
  const projectId = useStore((s) => newProjectId ?? (probes ? s.sessions.find((x) => x.id === s.activeId)?.projectId : undefined))
  const disabled =
    useStore((s) => (newProjectId ? (s.newCaps?.projectId === newProjectId ? s.newCaps.mcpOff : undefined) : s.activeId ? s.mcpDisabled[s.activeId] : undefined)) ?? []
  const running = useStore((s) => turnRunning(s, s.activeId))
  const toggleSessionMcp = useStore((s) => s.toggleSessionMcp)
  const setSessionMcp = useStore((s) => s.setSessionMcp)
  const setNewCaps = useStore((s) => s.setNewCaps)
  const openMcp = useStore((s) => s.openMcp)

  const configured = useServers(projectId)
  const plugins = rosterOf(usePluginRead(ownsRoster || mcpNone ? undefined : 'claude', projectId, open))
  const servers: SessionServer[] = [...configured, ...pluginServers(plugins)]
  const { status, setStatus, probing } = useMcpProbe(open && !atStart, projectId, running)
  const { pending, mark } = usePending(activeId, running)
  const live = useLive(open, activeId, ownsRoster || mcpNone)
  const [testing, setTesting] = useState<string | null>(null)
  const statusOf = (s: McpServerInfo): McpServerStatus | undefined => (atStart ? undefined : (status[s.name] ?? live?.[s.name]))

  const testConnection = (s: McpServerInfo): void => {
    if (!projectId) return
    setTesting(s.name)
    const live = activeId ? window.api.reconnectMcpServer(activeId, s.name) : Promise.resolve(null)
    live
      .then((res) => res ?? window.api.testMcpServer(projectId, s.scope, s.name))
      .then((res) => {
        setStatus((prev) => ({ ...prev, [s.name]: res }))
        mark([s.name], false)
        setTesting((cur) => (cur === s.name ? null : cur))
      })
  }

  const off = new Set(disabled)
  const isOn = (s: McpServerInfo): boolean => !off.has(s.name) && !s.projectDisabled && !undecided(s)
  const health = (s: SessionServer): McpHealth | undefined => {
    if (!isOn(s)) return undefined
    if (atStart || pending.has(s.name)) return 'pending'
    if (live && !live[s.name]) return 'next'
    if (s.plugin && !live) return 'pending'
    if (testing === s.name || probing) return 'checking'
    return HEALTH[statusOf(s)?.status ?? 'pending'] ?? 'checking'
  }

  const newOff = (names: string[], on: boolean): void => {
    const next = on ? disabled.filter((n) => !names.includes(n)) : [...new Set([...disabled, ...names])]
    setNewCaps(newProjectId!, { mcpOff: next })
  }

  return {
    activeId,
    atStart,
    ownsRoster,
    servers,
    off,
    on: servers.filter(isOn).length,
    failed: servers.filter((s) => health(s) === 'fail').length,
    waiting: servers.filter((s) => s.approval?.state === 'pending').length,
    health,
    reason: (s: McpServerInfo): string | undefined => statusOf(s)?.error,
    tools: (s: McpServerInfo): string[] | undefined => statusOf(s)?.tools?.map((t) => t.name),
    testing,
    testConnection,
    toggle: (name: string): void => {
      if (atStart) return newOff([name], off.has(name))
      if (!activeId) return
      mark([name], off.has(name))
      toggleSessionMcp(activeId, name)
    },
    setMany: (names: string[], next: boolean): void => {
      if (atStart) return newOff(names, next)
      if (!activeId) return
      mark(next ? names.filter((n) => off.has(n)) : names, next)
      setSessionMcp(activeId, names, next)
    },
    openManager: (focus?: string): void =>
      openMcp(activeId ? { mode: 'roster', sessionId: activeId, ...(focus ? { focus } : {}) } : undefined)
  }
}

export type SessionMcp = ReturnType<typeof useSessionMcp>
