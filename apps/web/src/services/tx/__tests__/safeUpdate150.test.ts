import type { TransactionData } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { faker } from '@faker-js/faker'
import { chainBuilder } from '@/tests/builders/chains'
import { safeInfoBuilder } from '@/tests/builders/safe'
import { createUpdateSafeTxs, extractTargetVersionFromUpdateSafeTx } from '@/services/tx/safeUpdateParams'
import { isSafeUpdateTxData } from '@/utils/transaction-guards'

// The UpdateSafe confirmation view (incl. the ERC-1271 owners warning) is only shown
// when the proposed transaction is recognised as a Safe update
describe('1.5.0 update transactions', () => {
  it.each([
    ['1.3.0', '1', false],
    ['1.3.0', '10', true],
    ['1.4.1', '1', false],
    ['1.4.1', '10', true],
  ])('routes a %s Safe update on chain %s (L2: %s) to the UpdateSafe view', async (version, chainId, l2) => {
    const chain = chainBuilder().with({ chainId, l2, recommendedMasterCopyVersion: '1.5.0' }).build()

    for (const fallbackHandler of [undefined, faker.finance.ethereumAddress()]) {
      const safe = safeInfoBuilder()
        .with({ chainId, version, fallbackHandler: fallbackHandler ? { value: fallbackHandler } : null })
        .build()

      const [tx, ...rest] = await createUpdateSafeTxs(safe, chain)
      const txData: TransactionData = {
        to: { value: tx.to },
        value: tx.value,
        hexData: tx.data,
        operation: tx.operation ?? 0,
        trustedDelegateCallTarget: true,
      }

      expect(rest).toHaveLength(0)
      expect(isSafeUpdateTxData(txData)).toBe(true)
      expect(extractTargetVersionFromUpdateSafeTx(txData, safe)).toBe('1.5.0')
    }
  })
})
