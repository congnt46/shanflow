// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BridgeFn, ComposerApi } from '@shared/protocol'
import { command } from './command'

export const composerCommands: { [K in keyof ComposerApi]: BridgeFn<K> } = {
  listPalette: command('listPalette'),
  engineSkills: command('engineSkills'),
  setEngineSkillEnabled: command('setEngineSkillEnabled'),
  listUserSkills: command('listUserSkills'),
  appEngineSkills: command('appEngineSkills'),
  setAppEngineSkillEnabled: command('setAppEngineSkillEnabled'),
  listFiles: command('listFiles'),
  listProjectPalette: command('listProjectPalette'),
  listProjectFiles: command('listProjectFiles')
}
