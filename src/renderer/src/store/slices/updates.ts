// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AvailableUpdate } from '@shared/protocol'
import type { EventHandlers, Slice } from './kit'
import { trace } from '../../components/lib/trace'

const api = window.api
const log = trace('store')
const evlog = trace('event')

export interface UpdateSlice {
  availableUpdate: AvailableUpdate | null
  updateRestarting: boolean
  loadAvailableUpdate(): Promise<void>
  restartToUpdate(): void
}

export const createUpdateSlice: Slice<UpdateSlice> = (set) => ({
  availableUpdate: null,
  updateRestarting: false,

  loadAvailableUpdate: async () => {
    try {
      const update = await api.getAvailableUpdate()
      set((s) => (s.availableUpdate ? {} : { availableUpdate: update }))
    } catch (err) {
      log.warn('getAvailableUpdate-failed', { err: String(err) })
    }
  },

  restartToUpdate: () => {
    log('restartToUpdate')
    set({ updateRestarting: true })
    api.restartToUpdate().catch((err) => {
      log.warn('restartToUpdate-failed', { err: String(err) })
      set({ updateRestarting: false })
    })
  }
})

export const updateEvents: EventHandlers<'update.available'> = {
  'update.available': (set, _get, e) => {
    evlog('update.available', { version: e.update.version, ready: e.update.ready })
    set({ availableUpdate: e.update })
  }
}
