import type { TransactionQueuedItem } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { getQueuedMultisigNonces } from '../historyHashes'

const SAFE = '0xA77DE01e157f9f57C7c4A326eeE9C4874D0598b6'
const OTHER_SAFE = '0x9fC3dc011b461664c835F2527fffb1169b3C213e'
const hash = (byte: string) => `0x${byte.repeat(32)}`

const queuedItem = (id: string, executionInfo: { type: string; nonce?: number }): TransactionQueuedItem =>
  ({
    type: 'TRANSACTION',
    conflictType: 'None',
    transaction: { id, executionInfo },
  }) as unknown as TransactionQueuedItem

describe('getQueuedMultisigNonces', () => {
  it('returns the nonces of the multisig transactions queued for the Safe', () => {
    const items = [
      queuedItem(`multisig_${SAFE}_${hash('aa')}`, { type: 'MULTISIG', nonce: 5 }),
      queuedItem(`multisig_${SAFE.toLowerCase()}_${hash('bb')}`, { type: 'MULTISIG', nonce: 7 }),
      queuedItem(`multisig_${OTHER_SAFE}_${hash('cc')}`, { type: 'MULTISIG', nonce: 6 }),
      queuedItem(`module_${SAFE}_${hash('dd')}`, { type: 'MODULE' }),
    ]

    expect(getQueuedMultisigNonces(items, SAFE)).toEqual([5, 7])
  })

  it('returns nothing without a loaded queue', () => {
    expect(getQueuedMultisigNonces(undefined, SAFE)).toEqual([])
  })
})
