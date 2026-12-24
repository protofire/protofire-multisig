import type { Hint } from '../types'
import { addressBookHint } from './addressBook'
import { batchingHint } from './batching'
import { creationTipHint } from './creationTip'
import {
  execAddressBookHint,
  execBackupSignerHint,
  execBatchingHint,
  execProposersHint,
  execRecoveryHint,
} from './executionTips'
import { proposersHint } from './proposers'

export const HINTS: readonly Hint[] = [
  proposersHint,
  batchingHint,
  addressBookHint,
  creationTipHint,
  execBackupSignerHint,
  execRecoveryHint,
  execAddressBookHint,
  execProposersHint,
  execBatchingHint,
]
