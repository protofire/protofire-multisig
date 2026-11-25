import { useEffect, type ReactElement, type ReactNode } from 'react'
import { JsonRpcProvider, Wallet } from 'ethers'
import type { Decorator } from '@storybook/react'
import type { ExtendedSafeInfo } from '@safe-global/store/slices/SafeInfo/types'
import { setWeb3ReadOnly } from '@/hooks/wallets/web3ReadOnly'
import { privateSafeKey } from '../utils/safeKey'
import type { PrivateTxRecord } from '../types'
import { createSafeRpcHandler } from './safeRpc'
import { buildPrivateTxData, buildSignedPayload, payloadToRecord } from './signedPayload'

// Public Hardhat test keys, used only to produce verifiable signatures in stories
export const STORY_OWNERS = [
  new Wallet('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'),
  new Wallet('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'),
]
export const STORY_SAFE = '0x9fC3dc011b461664c835F2527fffb1169b3C213e'
export const STORY_CHAIN_ID = '1'
export const STORY_SAFE_VERSION = '1.4.1'
export const STORY_NONCE = 3

const STORY_RPC_URL = 'https://rpc.private-queue.story'

export const storyRpcHandler = createSafeRpcHandler(STORY_RPC_URL, STORY_CHAIN_ID, {
  version: STORY_SAFE_VERSION,
  owners: STORY_OWNERS.map(({ address }) => address),
  threshold: 2,
  nonce: STORY_NONCE,
})

let storyProvider: JsonRpcProvider | undefined

const getStoryProvider = (): JsonRpcProvider =>
  (storyProvider ??= new JsonRpcProvider(STORY_RPC_URL, Number(STORY_CHAIN_ID), { staticNetwork: true }))

const StoryReadOnlyProvider = ({ children }: { children: ReactNode }): ReactElement => {
  useEffect(() => {
    setWeb3ReadOnly(getStoryProvider())
    return () => setWeb3ReadOnly(undefined)
  }, [])
  return <>{children}</>
}

export const withStoryReadOnlyProvider: Decorator = (Story) => (
  <StoryReadOnlyProvider>
    <Story />
  </StoryReadOnlyProvider>
)

export const buildStoryPayload = (signerCount: number, nonce = STORY_NONCE) =>
  buildSignedPayload({
    chainId: STORY_CHAIN_ID,
    safe: STORY_SAFE,
    safeVersion: STORY_SAFE_VERSION,
    tx: buildPrivateTxData({ nonce }),
    signers: STORY_OWNERS.slice(0, signerCount),
  })

export const buildStoryRecord = (signerCount: number, nonce = STORY_NONCE): PrivateTxRecord =>
  payloadToRecord(buildStoryPayload(signerCount, nonce), nonce)

export const storyPrivateQueueState = (records: PrivateTxRecord[], isLinksMode = true) => {
  const key = privateSafeKey(STORY_CHAIN_ID, STORY_SAFE)
  return {
    modes: isLinksMode ? { [key]: 'links' } : {},
    txs: { [key]: Object.fromEntries(records.map((record) => [record.safeTxHash, record])) },
  }
}

/** The Safe as `readSafeInfoFromChain` reads it from the story RPC */
export const storyOnChainState: ExtendedSafeInfo = {
  address: { value: STORY_SAFE },
  chainId: STORY_CHAIN_ID,
  nonce: STORY_NONCE,
  threshold: 2,
  owners: STORY_OWNERS.map(({ address }) => ({ value: address })),
  implementation: { value: '0x41675C099F32341bf84BFc5382aF534df5C7461a' },
  implementationVersionState: 'UP_TO_DATE',
  modules: null,
  fallbackHandler: null,
  guard: null,
  version: STORY_SAFE_VERSION,
  deployed: true,
  txQueuedTag: null,
  txHistoryTag: null,
  collectiblesTag: null,
  messagesTag: null,
}
