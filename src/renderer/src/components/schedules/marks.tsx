// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RunGlyph } from './run-outcome'

export function KebabMark() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="8" cy="3.4" r="1.3" />
      <circle cx="8" cy="8" r="1.3" />
      <circle cx="8" cy="12.6" r="1.3" />
    </svg>
  )
}

export function FolderMark() {
  return (
    <svg className="ic" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 4.5a1 1 0 0 1 1-1h3.1l1.3 1.5H13a1 1 0 0 1 1 1v5.6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4.5z" />
    </svg>
  )
}

export function ChevMark() {
  return (
    <svg className="chev" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M2 4l3 3 3-3" />
    </svg>
  )
}

export function PlusMark() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      <path d="M6 2v8M2 6h8" />
    </svg>
  )
}

const SHIELD = 'M7 1.8 11.5 3.6V7.3C11.5 9.9 9.5 11.9 7 12.7 4.5 11.9 2.5 9.9 2.5 7.3V3.6Z'
const BUBBLE = 'M3.6 2.6H10.4A2 2 0 0 1 12.4 4.6V7.4A2 2 0 0 1 10.4 9.4H6.4L3.4 11.8V9.4A2 2 0 0 1 1.6 7.4V4.6A2 2 0 0 1 3.6 2.6Z'

export function RunGlyphMark({ glyph }: { glyph: RunGlyph }) {
  if (glyph === 'x')
    return (
      <svg className="gls x" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M3 3l6 6M9 3l-6 6" />
      </svg>
    )
  if (glyph === 'dash')
    return (
      <svg className="gls" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2.5 6h7" />
      </svg>
    )
  if (glyph === 'clock')
    return (
      <svg className="gls" viewBox="0 0 12 12" aria-hidden="true">
        <circle cx="6" cy="6" r="4.6" />
        <path d="M6 3.4V6l1.8 1.1" />
      </svg>
    )
  return (
    <span className={`s-dot ${glyph}`}>
      {(glyph === 'perm' || glyph === 'ask') && (
        <svg viewBox="0 0 14 14" aria-hidden="true">
          <path d={glyph === 'perm' ? SHIELD : BUBBLE} />
        </svg>
      )}
    </span>
  )
}
