import { HintPlacement, type Hint } from '../types'

export const creationTipHint: Hint = {
  id: 'creation-tip',
  surface: 'loading',
  placement: HintPlacement.SAFE_CREATION_LOADING,
  priority: 10,
  isEligible: () => true,
  isSuppressed: () => false,
  title: 'While you wait',
  body: 'Every transaction from your Safe Account needs confirmations from its signers. Share the Safe address with them so they can open it too.',
}
