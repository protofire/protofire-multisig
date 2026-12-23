import { faker } from '@faker-js/faker'
import type { TransactionDetails } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { SettingsInfoType, TransactionInfoType, TransferDirection } from '@safe-global/store/gateway/types'
import { Safe__factory } from '@safe-global/utils/types/contracts'
import { checksumAddress } from '@safe-global/utils/utils/addresses'
import { txDataBuilder, txInfoBuilder } from '@/tests/builders/safeTx'
import { getExecutedTxSignal } from './executedTxSignal'

const safeInterface = Safe__factory.createInterface()

const RECIPIENT = checksumAddress(faker.finance.ethereumAddress())

const buildTxDetails = (
  txInfo: Record<string, unknown>,
  txData: TransactionDetails['txData'] = txDataBuilder().build(),
): TransactionDetails =>
  ({
    safeAddress: faker.finance.ethereumAddress(),
    txId: `multisig_${faker.string.hexadecimal({ length: 64 })}`,
    txStatus: 'AWAITING_EXECUTION',
    txInfo,
    txData,
  }) as unknown as TransactionDetails

const transfer = (direction: TransferDirection, type: string = TransactionInfoType.TRANSFER) =>
  buildTxDetails({
    type,
    direction,
    sender: { value: faker.finance.ethereumAddress() },
    recipient: { value: RECIPIENT },
    transferInfo: { type: 'NATIVE_COIN', value: '1' },
  })

const settingsChange = (type: SettingsInfoType) =>
  buildTxDetails({ type: TransactionInfoType.SETTINGS_CHANGE, settingsInfo: { type } })

const multiSend = (calls: string[]) =>
  buildTxDetails(
    { ...txInfoBuilder().build(), methodName: 'multiSend' },
    txDataBuilder()
      .with({
        dataDecoded: {
          method: 'multiSend',
          parameters: [
            {
              name: 'transactions',
              type: 'bytes',
              value: '0x',
              valueDecoded: calls.map((data) => ({
                operation: 0,
                to: faker.finance.ethereumAddress(),
                value: '0',
                data,
              })),
            },
          ],
        },
      })
      .build(),
  )

const addOwnerCall = () => safeInterface.encodeFunctionData('addOwnerWithThreshold', [RECIPIENT, 2])
const changeThresholdCall = () => safeInterface.encodeFunctionData('changeThreshold', [2])
const erc20TransferCall = () => '0xa9059cbb' + '0'.repeat(128)

describe('getExecutedTxSignal', () => {
  it('returns undefined while the tx details are loading (or without a tx)', () => {
    expect(getExecutedTxSignal(undefined, {})).toBeUndefined()
  })

  describe('transfer-out', () => {
    it('marks an outgoing transfer to an unknown recipient', () => {
      expect(getExecutedTxSignal(transfer(TransferDirection.OUTGOING), {})).toEqual({
        kind: 'transfer-out',
        recipientKnown: false,
      })
    })

    it('marks the recipient as known when it is in the address book', () => {
      const addressBook = { [RECIPIENT]: 'Alice' }

      expect(getExecutedTxSignal(transfer(TransferDirection.OUTGOING), addressBook)).toEqual({
        kind: 'transfer-out',
        recipientKnown: true,
      })
    })

    it('matches the recipient regardless of address case', () => {
      const addressBook = { [RECIPIENT.toLowerCase()]: 'Alice' }

      expect(getExecutedTxSignal(transfer(TransferDirection.OUTGOING), addressBook)?.recipientKnown).toBe(true)
    })

    it('treats incoming transfers as other', () => {
      expect(getExecutedTxSignal(transfer(TransferDirection.INCOMING), {})).toEqual({
        kind: 'other',
        recipientKnown: false,
      })
    })

    it('treats swap fulfilments as other', () => {
      const swap = transfer(TransferDirection.OUTGOING, TransactionInfoType.SWAP_TRANSFER)

      expect(getExecutedTxSignal(swap, {})?.kind).toBe('other')
    })
  })

  describe('owners', () => {
    it.each([
      SettingsInfoType.ADD_OWNER,
      SettingsInfoType.REMOVE_OWNER,
      SettingsInfoType.SWAP_OWNER,
      SettingsInfoType.CHANGE_THRESHOLD,
    ])('marks a %s settings change', (type) => {
      expect(getExecutedTxSignal(settingsChange(type), {})).toEqual({ kind: 'owners', recipientKnown: false })
    })

    it('marks a batch that only manages signers', () => {
      expect(getExecutedTxSignal(multiSend([addOwnerCall(), changeThresholdCall()]), {})?.kind).toBe('owners')
    })

    it.each([SettingsInfoType.ENABLE_MODULE, SettingsInfoType.SET_GUARD, SettingsInfoType.CHANGE_IMPLEMENTATION])(
      'treats a %s settings change as other',
      (type) => {
        expect(getExecutedTxSignal(settingsChange(type), {})?.kind).toBe('other')
      },
    )
  })

  describe('batch', () => {
    it('marks a multiSend batch', () => {
      expect(getExecutedTxSignal(multiSend([erc20TransferCall(), erc20TransferCall()]), {})).toEqual({
        kind: 'batch',
        recipientKnown: false,
      })
    })

    it('marks a batch that mixes signer changes with other calls', () => {
      expect(getExecutedTxSignal(multiSend([addOwnerCall(), erc20TransferCall()]), {})?.kind).toBe('batch')
    })
  })

  it('treats any other tx as other', () => {
    expect(getExecutedTxSignal(buildTxDetails(txInfoBuilder().with({ methodName: 'approve' }).build()), {})).toEqual({
      kind: 'other',
      recipientKnown: false,
    })
  })
})
