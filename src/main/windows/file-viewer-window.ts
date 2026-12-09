// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'path'
import { BrowserWindow, type WebContents } from 'electron'
import { CHANNELS, type FileOpenRequest, type FindInPageOptions } from '@shared/protocol'
import { SenderFileWatchers } from '../file-viewer/viewer-watch'
import { DEMO_PARTITION, DEMO_SCHEME, unmountDemo } from '../file-viewer/demo-protocol'
import {
  blockReloadAccelerators,
  isDev,
  openLinksExternally,
  quitOnCtrlQ,
  revealWindow,
  sharedWindowOptions
} from './window-shared'
import { forwardAppChords } from '../menu/forward-app-chords'

let fileViewerWindow: BrowserWindow | null = null
let viewerReady = false
let pendingOpen: FileOpenRequest | null = null

const fileWatchers = new SenderFileWatchers(CHANNELS.fileChanged)

export function getFileViewerWindow(): BrowserWindow | null {
  return fileViewerWindow
}

function createFileViewerWindow(): void {
  const base = sharedWindowOptions()
  fileViewerWindow = new BrowserWindow({
    ...base,
    webPreferences: { ...base.webPreferences, webviewTag: true },
    width: 720,
    height: 820,
    minWidth: 480,
    minHeight: 420
  })

  hardenWebviewAttach(fileViewerWindow.webContents)
  blockReloadAccelerators(fileViewerWindow.webContents)
  forwardAppChords(fileViewerWindow, 'viewer')
  quitOnCtrlQ(fileViewerWindow.webContents)
  fileViewerWindow.on('ready-to-show', surfaceFileViewer)
  fileViewerWindow.webContents.on('found-in-page', (_e, result) => {
    fileViewerWindow?.webContents.send(CHANNELS.findResult, {
      matches: result.matches,
      activeMatchOrdinal: result.activeMatchOrdinal
    })
  })
  fileViewerWindow.on('closed', () => {
    fileViewerWindow = null
    viewerReady = false
    pendingOpen = null
    unmountDemo()
  })

  openLinksExternally(fileViewerWindow.webContents)

  if (isDev) {
    fileViewerWindow.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/fileviewer.html`)
  } else {
    fileViewerWindow.loadFile(join(__dirname, '../renderer/fileviewer.html'))
  }
}

function hardenWebviewAttach(wc: import('electron').WebContents): void {
  wc.on('will-attach-webview', (event, webPreferences, params) => {
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    webPreferences.webSecurity = true
    delete webPreferences.preload
    delete params.allowpopups
    const partition = params.partition ?? ''
    const src = params.src ?? ''
    if (partition !== DEMO_PARTITION || !src.startsWith(`${DEMO_SCHEME}://`)) event.preventDefault()
  })
}

function surfaceFileViewer(): void {
  if (!fileViewerWindow) return
  if (revealWindow(fileViewerWindow)) return
  if (fileViewerWindow.isMinimized()) fileViewerWindow.restore()
  fileViewerWindow.show()
  fileViewerWindow.focus()
}

export function openFileViewer(req: FileOpenRequest): void {
  if (!fileViewerWindow) {
    pendingOpen = req
    createFileViewerWindow()
    return
  }
  surfaceFileViewer()
  if (viewerReady) {
    fileViewerWindow.webContents.send(CHANNELS.fileOpen, req)
  } else {
    pendingOpen = req
  }
}

export function markViewerReady(): void {
  viewerReady = true
  if (pendingOpen && fileViewerWindow) {
    fileViewerWindow.webContents.send(CHANNELS.fileOpen, pendingOpen)
  }
  pendingOpen = null
}

export function findInViewer(text: string, options?: FindInPageOptions): void {
  if (text) fileViewerWindow?.webContents.findInPage(text, options)
}

export function stopFindInViewer(): void {
  fileViewerWindow?.webContents.stopFindInPage('clearSelection')
}

export function watchViewerFile(path: string, sender: WebContents): void {
  fileWatchers.watch(path, sender)
}

export function unwatchViewerFile(path: string, sender: WebContents): void {
  fileWatchers.unwatch(path, sender)
}
