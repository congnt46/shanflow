// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { watch as fsWatch, type FSWatcher } from 'fs'
import { basename, dirname } from 'path'

const DEBOUNCE_MS = 150

export interface DirWatchHandle {
  close(): void
}
export type DirWatcher = (dir: string, onChange: (filename: string | null) => void) => DirWatchHandle

interface Entry {
  refs: number
  handle: DirWatchHandle
  timer: ReturnType<typeof setTimeout> | null
}

export class ViewerFileWatchers {
  private readonly entries = new Map<string, Entry>()

  constructor(
    private readonly push: (path: string) => void,
    private readonly watchDir: DirWatcher = defaultDirWatcher
  ) {}

  watch(path: string): void {
    const existing = this.entries.get(path)
    if (existing) {
      existing.refs++
      return
    }
    const base = basename(path)
    const handle = this.watchDir(dirname(path), (filename) => {
      if (filename !== null && basename(filename) !== base) return
      this.schedule(path)
    })
    this.entries.set(path, { refs: 1, handle, timer: null })
  }

  unwatch(path: string): void {
    const entry = this.entries.get(path)
    if (!entry) return
    if (--entry.refs > 0) return
    if (entry.timer) clearTimeout(entry.timer)
    entry.handle.close()
    this.entries.delete(path)
  }

  closeAll(): void {
    for (const entry of this.entries.values()) {
      if (entry.timer) clearTimeout(entry.timer)
      entry.handle.close()
    }
    this.entries.clear()
  }

  private schedule(path: string): void {
    const entry = this.entries.get(path)
    if (!entry) return
    if (entry.timer) clearTimeout(entry.timer)
    entry.timer = setTimeout(() => {
      entry.timer = null
      this.push(path)
    }, DEBOUNCE_MS)
  }
}

export interface WatchSender {
  readonly id: number
  isDestroyed(): boolean
  send(channel: string, payload: { path: string }): void
  once(event: 'destroyed', listener: () => void): unknown
}

export class SenderFileWatchers {
  private readonly bySender = new Map<number, ViewerFileWatchers>()

  public constructor(
    private readonly channel: string,
    private readonly watchDir: DirWatcher = defaultDirWatcher
  ) {}

  public watch(path: string, sender: WatchSender): void {
    this.forSender(sender).watch(path)
  }

  public unwatch(path: string, sender: WatchSender): void {
    this.bySender.get(sender.id)?.unwatch(path)
  }

  private forSender(sender: WatchSender): ViewerFileWatchers {
    const known = this.bySender.get(sender.id)
    if (known) return known
    const watchers = new ViewerFileWatchers((path) => {
      if (!sender.isDestroyed()) sender.send(this.channel, { path })
    }, this.watchDir)
    this.bySender.set(sender.id, watchers)
    sender.once('destroyed', () => {
      watchers.closeAll()
      this.bySender.delete(sender.id)
    })
    return watchers
  }
}

function defaultDirWatcher(dir: string, onChange: (filename: string | null) => void): DirWatchHandle {
  let watcher: FSWatcher
  try {
    watcher = fsWatch(dir, { persistent: false }, (_event, filename) =>
      onChange(filename === null ? null : filename.toString())
    )
  } catch {
    return { close: () => {} }
  }
  watcher.on('error', () => {})
  return { close: () => watcher.close() }
}
