import type { FEATURES } from '@safe-global/utils/utils/chains'

export type HintId =
  | 'proposers'
  | 'batching'
  | 'address-book'
  | 'creation-tip'
  | 'exec-backup-signer'
  | 'exec-proposers'
  | 'exec-batching'
  | 'exec-recovery'
  | 'exec-address-book'

export type HintSurface = 'inline' | 'loading'

export type HintState = { status: 'dismissed' } | { status: 'done' } | { status: 'snoozed'; until: number }

export const HintPlacement = {
  QUEUE_TX_AWAITING_SIGNATURES: 'queue-tx-awaiting-signatures',
  QUEUE: 'queue',
  SAFE_CREATION_LOADING: 'safe-creation-loading',
  TX_EXECUTION_LOADING: 'tx-execution-loading',
} as const

export type HintPlacement = (typeof HintPlacement)[keyof typeof HintPlacement]

export type ExecutedTxKind = 'transfer-out' | 'owners' | 'batch' | 'other'

export type ExecutedTxSignal = {
  kind: ExecutedTxKind
  // True when the recipient of an outgoing transfer is in the address book
  recipientKnown: boolean
}

export type HintContext = {
  chainId: string
  enabledFeatures: FEATURES[]
  threshold: number
  ownersCount: number
  // undefined while proposers are loading
  proposersCount: number | undefined
  signerAddress: string | undefined
  // Times (ms) when the user created transactions in this Safe, tracked locally
  txCreatedAt: number[]
  // Contacts in the local address book of the current chain
  addressBookCount: number
  // The transaction on the execution screen; undefined while its details load or on other screens
  executedTx?: ExecutedTxSignal
  // Recovery of the current Safe, read from the app-wide recovery store
  isRecoveryLoaded: boolean
  isRecoveryUnavailable: boolean
  // undefined until recovery has loaded
  recoveryModulesCount: number | undefined
  // Stored state of each hint for this signer in this Safe on this chain (snoozes may be expired)
  hintStates: Partial<Record<HintId, HintState>>
  // How many times each loading tip was shown in this Safe on this chain
  loadingTipShows: Partial<Record<HintId, number>>
  // undefined when no Safe is open (e.g. the Safe creation screen)
  visitCount: number | undefined
  lastInlineShownAt: number | undefined
  // Inline hints shown since the page loaded
  sessionInlineCount: number
  sessionShownHintIds: readonly HintId[]
  now: number
}

// Context fields a slot provides itself (e.g. the tx on the execution screen)
export type HintContextOverrides = Pick<HintContext, 'executedTx'>

export type HintCta = {
  label: string
  href: string
}

export type Hint = {
  id: HintId
  surface: HintSurface
  placement: HintPlacement
  // Higher wins when several hints are eligible for one placement
  priority: number
  // If set, the hint shows only on chains where this flag is enabled
  featureFlag?: FEATURES
  isEligible: (ctx: HintContext) => boolean
  isSuppressed: (ctx: HintContext) => boolean
  title: string
  body: string
  cta?: HintCta
}
