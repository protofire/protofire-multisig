import { AppRoutes } from '@/config/routes'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { HintPlacement, type Hint } from '../types'

export const PROPOSERS_MIN_THRESHOLD = 2
export const PROPOSERS_MIN_OWNERS = 3

export const proposersHint: Hint = {
  id: 'proposers',
  surface: 'inline',
  placement: HintPlacement.QUEUE_TX_AWAITING_SIGNATURES,
  priority: 20,
  featureFlag: FEATURES.PROPOSERS,
  isEligible: ({ threshold, ownersCount }) =>
    threshold >= PROPOSERS_MIN_THRESHOLD && ownersCount >= PROPOSERS_MIN_OWNERS,
  // Stay hidden until proposers have loaded, so the hint never flashes for a Safe that has some
  isSuppressed: ({ proposersCount }) => proposersCount === undefined || proposersCount > 0,
  title: 'Let others propose transactions',
  body: 'Add a proposer so a teammate can prepare transactions without being a signer. Signers only need to review and confirm.',
  cta: { label: 'Add a proposer', href: AppRoutes.settings.setup },
}
