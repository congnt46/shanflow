// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { useStore } from '../../../store'
import { FileFindBar } from '../../FileFindBar'
import { focusFindField, useFindTarget } from '../../../shortcuts/findTargets'
import { trace } from '../../lib/trace'
import { openFoldHolding } from './TurnFold'

const log = trace('thread')

const HL_ALL = 'session-find'
const HL_CUR = 'session-find-cur'

const canHighlight = (): boolean => typeof Highlight !== 'undefined' && 'highlights' in CSS

function computeRanges(root: HTMLElement, query: string): Range[] {
  const q = query.toLowerCase()
  const out: Range[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const hay = node.textContent?.toLowerCase()
    if (!hay) continue
    let from = 0
    let idx: number
    while ((idx = hay.indexOf(q, from)) !== -1) {
      const r = document.createRange()
      r.setStart(node, idx)
      r.setEnd(node, idx + q.length)
      out.push(r)
      from = idx + q.length
    }
  }
  return out
}

export function SessionFind({
  sessionId,
  colRef,
  reveal,
  showWhole
}: {
  sessionId: string
  colRef: RefObject<HTMLDivElement | null>
  reveal: (el: Element, how: ScrollIntoViewOptions) => void
  showWhole: (on: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const [total, setTotal] = useState(0)
  const [scan, setScan] = useState(0)
  const ranges = useRef<Range[]>([])
  const barRef = useRef<HTMLDivElement>(null)
  const length = useStore((s) => s.threads[sessionId]?.length ?? 0)

  useFindTarget(
    {
      holds: () => !!colRef.current?.closest('.thread')?.contains(document.activeElement),
      isOpen: () => open,
      open: () => {
        const seed = window.getSelection()?.toString().split('\n')[0] ?? ''
        log('find-open', { seeded: seed.length > 0 })
        setOpen(true)
        if (seed) setQuery(seed)
        focusFindField(barRef.current?.querySelector('input'))
      },
      next: () => step(1),
      prev: () => step(-1)
    },
    true
  )

  useEffect(() => {
    showWhole(open)
  }, [open])

  useEffect(() => {
    const root = colRef.current
    if (!open || !root) return
    const watch = new MutationObserver(() => setScan((n) => n + 1))
    watch.observe(root, { childList: true, subtree: true, characterData: true })
    return () => watch.disconnect()
  }, [open, colRef])

  useEffect(() => {
    const root = colRef.current
    if (!open || !query || !root) {
      ranges.current = []
      setTotal(0)
      if (canHighlight()) {
        CSS.highlights.delete(HL_ALL)
        CSS.highlights.delete(HL_CUR)
      }
      return
    }
    ranges.current = computeRanges(root, query)
    setTotal(ranges.current.length)
    setActiveIdx((i) => Math.max(0, Math.min(i, ranges.current.length - 1)))
  }, [open, query, length, scan, colRef])

  useEffect(() => setActiveIdx(0), [open, query])

  const current = (): Range | undefined => ranges.current[Math.min(activeIdx, ranges.current.length - 1)]

  useEffect(() => {
    if (!canHighlight()) return
    const cur = current()
    if (!cur) {
      CSS.highlights.delete(HL_ALL)
      CSS.highlights.delete(HL_CUR)
      return
    }
    CSS.highlights.set(HL_ALL, new Highlight(...ranges.current))
    CSS.highlights.set(HL_CUR, new Highlight(cur))
  }, [activeIdx, total, open, query, scan])

  useEffect(() => {
    const cur = current()
    if (!cur) return
    const show = () => reveal(cur.startContainer.parentElement!, { block: 'center' })
    if (openFoldHolding(cur.startContainer)) requestAnimationFrame(show)
    else show()
  }, [activeIdx, total, open, query])

  const step = (dir: 1 | -1) => {
    const n = ranges.current.length
    if (!n) return
    log('find-step', { dir: dir > 0 ? 'next' : 'prev' })
    setActiveIdx((i) => (i + dir + n) % n)
  }

  const close = () => {
    log('find-close')
    setOpen(false)
    setQuery('')
  }

  if (!open) return null
  return (
    <div className="thread-find" ref={barRef}>
      <FileFindBar
        label="Find in session"
        query={query}
        count={{ cur: total ? Math.min(activeIdx, total - 1) + 1 : 0, total }}
        onQuery={setQuery}
        onNext={() => step(1)}
        onPrev={() => step(-1)}
        onClose={close}
      />
    </div>
  )
}
