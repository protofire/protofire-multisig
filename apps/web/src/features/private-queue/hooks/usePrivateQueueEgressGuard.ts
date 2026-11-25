import { useLayoutEffect, useState } from 'react'
import { useStore } from 'react-redux'
import { useAppSelector, type RootState } from '@/store'
import { peekCapturedPrivateLink } from '@/config/privateLinkCapture'
import { selectLinksModeSafeKeys } from '../store'
import { buildEgressPolicy, installEgressGuard, type EgressPolicy } from '../services/egressGuard'

const createPolicyGetter = (getState: () => RootState, capturedToken?: string): (() => EgressPolicy) => {
  let cache: { state: RootState; policy: EgressPolicy } | undefined

  return () => {
    const state = getState()
    if (cache?.state !== state) cache = { state, policy: buildEgressPolicy(state, capturedToken) }
    return cache.policy
  }
}

/**
 * Blocks outgoing requests that carry private transaction data while any Safe is in links mode
 * or a private link was captured on page load. The captured link stays protected for the session.
 */
export const usePrivateQueueEgressGuard = (): void => {
  const store = useStore<RootState>()
  const [capturedToken] = useState(peekCapturedPrivateLink)
  const hasLinksModeSafes = useAppSelector((state) => selectLinksModeSafeKeys(state).length > 0)
  const isActive = hasLinksModeSafes || Boolean(capturedToken)

  useLayoutEffect(() => {
    if (!isActive) return
    return installEgressGuard(createPolicyGetter(store.getState, capturedToken))
  }, [isActive, store, capturedToken])
}
