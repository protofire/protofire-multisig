import { FEATURES } from '@safe-global/utils/utils/chains'
import { HintPlacement, type Hint } from '../types'
import { proposersHint } from './proposers'

// Loading tips on the transaction execution waiting screen. They rotate: each stops after
// MAX_LOADING_TIP_SHOWS shows in a Safe, so the next-highest one takes its place.
// `executedTx` describes the tx being executed; it is undefined until its details load.

export const execRecoveryHint: Hint = {
  id: 'exec-recovery',
  surface: 'loading',
  placement: HintPlacement.TX_EXECUTION_LOADING,
  priority: 28,
  featureFlag: FEATURES.RECOVERY,
  isEligible: ({ executedTx, recoveryModulesCount }) => executedTx?.kind === 'owners' && recoveryModulesCount === 0,
  isSuppressed: ({ executedTx, isRecoveryLoaded, isRecoveryUnavailable }) =>
    !isRecoveryLoaded || isRecoveryUnavailable || !executedTx,
  title: 'Plan for lost signer keys',
  body: 'Set up account recovery so a trusted recoverer can restore access to this Safe. Find it in Settings, Security.',
}

export const execAddressBookHint: Hint = {
  id: 'exec-address-book',
  surface: 'loading',
  placement: HintPlacement.TX_EXECUTION_LOADING,
  priority: 25,
  isEligible: ({ executedTx }) => executedTx?.kind === 'transfer-out' && !executedTx.recipientKnown,
  isSuppressed: ({ executedTx }) => !executedTx,
  title: 'Save this recipient',
  body: "Add the recipient to your address book. You'll see a name instead of a raw address next time.",
}

export const execBackupSignerHint: Hint = {
  id: 'exec-backup-signer',
  surface: 'loading',
  placement: HintPlacement.TX_EXECUTION_LOADING,
  priority: 30,
  isEligible: ({ ownersCount }) => ownersCount === 1,
  // The signers are changing right now, so the owner count is about to be outdated
  isSuppressed: ({ executedTx }) => executedTx?.kind === 'owners',
  title: 'Add a backup signer',
  body: 'Your Safe has one signer. If that key is lost, so is access to the funds. Add a signer in Settings.',
}

export const execProposersHint: Hint = {
  id: 'exec-proposers',
  surface: 'loading',
  placement: HintPlacement.TX_EXECUTION_LOADING,
  priority: 20,
  featureFlag: FEATURES.PROPOSERS,
  isEligible: proposersHint.isEligible,
  isSuppressed: proposersHint.isSuppressed,
  title: 'Let teammates propose transactions',
  body: 'Add a proposer so a teammate can prepare transactions without being a signer. Set it up in Settings, Setup.',
}

export const execBatchingHint: Hint = {
  id: 'exec-batching',
  surface: 'loading',
  placement: HintPlacement.TX_EXECUTION_LOADING,
  priority: 10,
  isEligible: () => true,
  isSuppressed: ({ executedTx }) => executedTx?.kind === 'batch',
  title: 'Execute several at once',
  body: 'Next time, add transactions to a batch. They are signed and executed together as one transaction.',
}
