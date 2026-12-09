// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { WebContents } from 'electron'
import type { FileOpenRequest, FindInPageOptions } from '@shared/protocol'
import { readFileForViewer } from '../../file-viewer/file-viewer'
import { mountDemo } from '../../file-viewer/demo-protocol'
import { pathKind } from '../../file-viewer/resolve-paths'
import { viewerRoots } from '../../allowed-root'
import {
  findInViewer,
  markViewerReady,
  openFileViewer,
  stopFindInViewer,
  unwatchViewerFile,
  watchViewerFile
} from '../../windows/file-viewer-window'
import type { HandlerContext, HandlersFor } from '../handler-context'

export function fileViewerHandlers(
  ctx: HandlerContext
): HandlersFor<
  | 'openFileViewer'
  | 'readFile'
  | 'fileViewerReady'
  | 'findInPage'
  | 'stopFindInPage'
  | 'watchViewerFile'
  | 'unwatchViewerFile'
  | 'mountDemo'
  | 'listRootDir'
  | 'filterRootFiles'
  | 'resolveRootPaths'
  | 'pathKind'
  | 'ignoreRootFiles'
> {
  return {
    openFileViewer: (req: FileOpenRequest) => openFileViewer(req),
    readFile: (path: string, line?: number) => readFileForViewer(path, line),
    fileViewerReady: () => markViewerReady(),
    findInPage: (text: string, options?: FindInPageOptions) => findInViewer(text, options),
    stopFindInPage: () => stopFindInViewer(),
    watchViewerFile: (path: string, sender?: WebContents) => watchViewerFile(path, sender!),
    unwatchViewerFile: (path: string, sender?: WebContents) => unwatchViewerFile(path, sender!),
    mountDemo: (path: string) => mountDemo(path, viewerRoots(ctx.projectStore)),
    listRootDir: (root: string, relDir: string) => ctx.manager.composerReads.listRootDir(root, relDir),
    filterRootFiles: (root: string, query: string) => ctx.manager.composerReads.filterRootFiles(root, query),
    resolveRootPaths: (root: string, paths: string[]) => ctx.manager.composerReads.resolveRootPaths(root, paths),
    pathKind: (path: string) => pathKind(path),
    ignoreRootFiles: (root: string, paths: string[]) => ctx.manager.vcs.ignoreRootFiles(root, paths)
  }
}
