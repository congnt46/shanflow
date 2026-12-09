// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { protocol, session, type Session } from 'electron'
import { readFileSync, statSync } from 'fs'
import { dirname, extname, relative, sep } from 'path'
import { canonicalPath } from '../allowed-root'
import { resolveWithin } from './file-viewer'

export const DEMO_SCHEME = 'demo'
export const DEMO_PARTITION = 'demo'

const MAX_BYTES = 10 * 1024 * 1024

const DEMO_CSP =
  "default-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self' data:; " +
  "style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; " +
  "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

const CONTENT_TYPE: Record<string, string> = {
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  wasm: 'application/wasm',
  map: 'application/json',
  txt: 'text/plain'
}

function contentType(path: string): string {
  return CONTENT_TYPE[extname(path).slice(1).toLowerCase()] ?? 'application/octet-stream'
}

function demoSession(): Session {
  return session.fromPartition(DEMO_PARTITION)
}

export function registerDemoScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: DEMO_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: false, stream: true }
    }
  ])
}

let mountedRoot: string | null = null

export function mountDemo(fileAbsPath: string, roots: string[]): { url: string } {
  const file = canonicalPath(fileAbsPath)
  const root = roots.map(canonicalPath).find((r) => file === r || file.startsWith(r + sep)) ?? dirname(file)

  unmountDemo()
  const ses = demoSession()

  ses.webRequest.onBeforeRequest((details, cb) => cb({ cancel: !details.url.startsWith(`${DEMO_SCHEME}://`) }))

  ses.protocol.handle(DEMO_SCHEME, (request) => {
    const rel = decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, '')
    const abs = resolveWithin(root, rel || 'index.html')
    if (!abs || !underRoot(abs, root)) return notFound()
    try {
      if (statSync(abs).size > MAX_BYTES) return new Response('too large', { status: 413 })
      return new Response(readFileSync(abs), {
        headers: { 'content-type': contentType(abs), 'content-security-policy': DEMO_CSP }
      })
    } catch {
      return notFound()
    }
  })

  mountedRoot = root
  const rel = relative(root, file) || 'index.html'
  return { url: `${DEMO_SCHEME}://demo/${rel.split(sep).map(encodeURIComponent).join('/')}` }
}

export function unmountDemo(): void {
  if (!mountedRoot) return
  const ses = demoSession()
  ses.protocol.unhandle(DEMO_SCHEME)
  ses.webRequest.onBeforeRequest(null)
  void ses.clearStorageData()
  mountedRoot = null
}

function underRoot(abs: string, root: string): boolean {
  const c = canonicalPath(abs)
  return c === root || c.startsWith(root + sep)
}

function notFound(): Response {
  return new Response('not found', { status: 404, headers: { 'content-security-policy': DEMO_CSP } })
}
