import { HintPlacement, type Hint, type HintContext } from '../types'

export const BATCHING_MIN_TXS = 2
export const BATCHING_WINDOW_MS = 10 * 60 * 1000

const countRecentTxs = ({ txCreatedAt, now }: HintContext): number =>
  txCreatedAt.filter((createdAt) => createdAt <= now && now - createdAt <= BATCHING_WINDOW_MS).length

export const batchingHint: Hint = {
  id: 'batching',
  surface: 'inline',
  placement: HintPlacement.QUEUE,
  priority: 10,
  isEligible: (ctx) => countRecentTxs(ctx) >= BATCHING_MIN_TXS,
  isSuppressed: () => false,
  title: 'Batch your transactions',
  body: 'Creating several transactions? Choose "Add to batch" instead of signing each one. Signers then confirm them all at once.',
}
