// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { EngineAuth, ExternalEngine } from '@shared/protocol'
import { agyBannerFor } from '../../engines/engine-words'
import { useStore } from '../../../store'
import { codexKeyTurnedDown, liveSignInCard, signInCardKind } from '../../../store/sign-in-state'
import { BUTTON, KEY_REJECTED_BANNER, USE_ANOTHER_KEY, bannerFor, type EngineBanner } from '../../engines/engine-copy'
import { EngineCopy, useCheckAgain, useEngineRecheck } from '../../newsession/EngineNotice'
import { ComposeBanner, type BannerAction } from './ComposeBanner'

const signsIn = (banner: EngineBanner): boolean => banner.action === 'signIn' || banner.action === 'newKey'

function bannerOf(engine: ExternalEngine, auth: EngineAuth | undefined, keyRejected: boolean): EngineBanner | undefined {
  if (engine !== 'codex') return auth && agyBannerFor(auth)
  return keyRejected ? KEY_REJECTED_BANNER : auth && bannerFor(auth)
}

export function EngineWall({ sessionId, engine }: { sessionId: string; engine: ExternalEngine }) {
  const auth = useStore((s) => s.engineAuth[engine])
  const keyRejected = useStore(codexKeyTurnedDown)
  const cardStands = useStore((s) => liveSignInCard(s.threads[sessionId], (m) => signInCardKind(engine, m, s) !== null) !== null)
  const loadEngineAuth = useStore((s) => s.loadEngineAuth)
  const act = useWallAction(engine)
  useEffect(() => {
    void loadEngineAuth(undefined, engine)
  }, [loadEngineAuth, engine])
  useEngineRecheck(true)
  const banner = bannerOf(engine, auth, keyRejected)
  if (!banner || (cardStands && signsIn(banner))) return null
  return <ComposeBanner tone="warn" word={banner.word} message={<EngineCopy text={banner.message} />} action={act(banner.action)} />
}

function useWallAction(engine: ExternalEngine): (action: EngineBanner['action']) => BannerAction {
  const checking = useStore((s) => s.engineChecking)
  const openSettings = useStore((s) => s.openSettings)
  const openSignIn = useStore((s) => s.openSignIn)
  const missing = useStore((s) => s.engineAuth[engine]?.state === 'missing')
  const checkAgain = useCheckAgain(engine)
  return (action) => {
    switch (action) {
      case 'settings':
        return { label: BUTTON.settings, onClick: () => openSettings(engine) }
      case 'check':
        return { label: checking ? BUTTON.checking : BUTTON.check, onClick: checkAgain }
      case 'signIn':
        return { label: missing ? 'Set up…' : 'Sign in', onClick: () => openSignIn('thread', { engine }) }
      case 'newKey':
        return { label: USE_ANOTHER_KEY, onClick: () => openSignIn('thread', { engine: 'codex', tab: 'apiKey' }) }
    }
  }
}
