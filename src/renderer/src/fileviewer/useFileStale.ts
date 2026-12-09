// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import { trace } from '../components/lib/trace'

const log = trace('fileviewer')

export function useFileStale(path: string | undefined): { stale: boolean; clear: () => void } {
  const [stalePath, setStalePath] = useState<string | null>(null)
  useEffect(() => {
    if (!path) return
    void window.api.watchViewerFile(path).catch((err) => log.error('watch', { path, err: String(err) }))
    const off = window.api.onFileChanged((c) => {
      if (c.path === path) setStalePath(path)
    })
    return () => {
      off()
      void window.api.unwatchViewerFile(path).catch(() => {})
    }
  }, [path])
  return { stale: !!path && stalePath === path, clear: () => setStalePath(null) }
}
