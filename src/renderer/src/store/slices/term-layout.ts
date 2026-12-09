// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Slice } from './kit'
import { TERM_COL_OPEN } from '../../components/dock/terminal/termCol'

export const TERM_BOTTOM_OPEN = 300
export const TERM_BOTTOM_FLOOR = 150

export type TermListPlacement = 'full' | 'bottom'

const KEY = 'termLayout'

interface Saved {
  bottomH: number
  colW: number
  listOff: Partial<Record<TermListPlacement, boolean>>
}

function read(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>
    return { bottomH: v.bottomH ?? TERM_BOTTOM_OPEN, colW: v.colW ?? TERM_COL_OPEN, listOff: v.listOff ?? {} }
  } catch {
    return { bottomH: TERM_BOTTOM_OPEN, colW: TERM_COL_OPEN, listOff: {} }
  }
}

export interface TermLayoutSlice {
  termBottomH: number
  termColW: number
  termListOff: Partial<Record<TermListPlacement, boolean>>
  setTermBottomH(px: number | null): void
  setTermColW(px: number | null): void
  toggleTermList(placement: TermListPlacement): void
}

export const createTermLayoutSlice: Slice<TermLayoutSlice> = (set, get) => {
  const saved = read()
  const save = (): void => {
    const s = get()
    localStorage.setItem(KEY, JSON.stringify({ bottomH: s.termBottomH, colW: s.termColW, listOff: s.termListOff }))
  }
  return {
    termBottomH: saved.bottomH,
    termColW: saved.colW,
    termListOff: saved.listOff,
    setTermBottomH: (px) => {
      set({ termBottomH: px ?? TERM_BOTTOM_OPEN })
      save()
    },
    setTermColW: (px) => {
      set({ termColW: px ?? TERM_COL_OPEN })
      save()
    },
    toggleTermList: (placement) => {
      set((s) => ({ termListOff: { ...s.termListOff, [placement]: !s.termListOff[placement] } }))
      save()
    }
  }
}
