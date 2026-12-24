import type { NewSpendingLimitFlowProps } from '@/features/spending-limits'
import { chainBuilder } from '@/tests/builders/chains'
import { ZERO_ADDRESS } from '@safe-global/utils/utils/constants'
import * as safeCoreSDK from '@/hooks/coreSDK/safeCoreSDK'
import * as txSender from '@/services/tx/tx-sender/create'
import * as spendingLimitParams from '@/features/spending-limits/services/spendingLimitParams'
import type Safe from '@safe-global/protocol-kit'
import type { SpendingLimitState } from '@/features/spending-limits'
import { createNewSpendingLimitTx } from '@/features/spending-limits/services/spendingLimitExecution'

const mockData: NewSpendingLimitFlowProps = {
  beneficiary: ZERO_ADDRESS,
  tokenAddress: ZERO_ADDRESS,
  amount: '1',
  resetTime: '0',
}

const mockChain = chainBuilder().build()

const mockModules = [{ value: '0xCFbFaC74C26F8647cBDb8c5caf80BB5b32E43134' }]

describe('createNewSpendingLimitTx', () => {
  let mockCreateEnableModuleTx: any
  let mockSDK: Safe

  beforeEach(() => {
    jest.resetAllMocks()

    mockCreateEnableModuleTx = jest.fn(() => ({
      data: {
        data: '0x',
        to: '0x',
      },
    }))

    mockSDK = {
      isModuleEnabled: jest.fn(() => false),
      getContractVersion: jest.fn(() => '1.3.0'),
      createEnableModuleTx: mockCreateEnableModuleTx,
      createTransaction: jest.fn(() => 'asd'),
    } as unknown as Safe

    jest.spyOn(txSender, 'createMultiSendCallOnlyTx').mockImplementation(jest.fn())
    jest.spyOn(safeCoreSDK, 'getSafeSDK').mockReturnValue(mockSDK)
  })

  it('returns undefined if there is no sdk instance', async () => {
    jest.spyOn(safeCoreSDK, 'getSafeSDK').mockReturnValue(undefined)
    const result = await createNewSpendingLimitTx(mockData, [], '4', mockChain, mockModules, true, 18)

    expect(result).toBeUndefined()
  })

  it('returns undefined if there is no contract address', async () => {
    jest.spyOn(safeCoreSDK, 'getSafeSDK').mockReturnValue(mockSDK)
    const result = await createNewSpendingLimitTx(mockData, [], '4', mockChain, mockModules, true, 18)

    expect(result).toBeUndefined()
  })

  it('creates a tx to enable the spending limit module if its not registered yet', async () => {
    await createNewSpendingLimitTx(mockData, [], '4', mockChain, [], true, 18)

    expect(mockCreateEnableModuleTx).toHaveBeenCalledTimes(1)
  })

  it('creates a tx to add a delegate if beneficiary is not a delegate yet', async () => {
    const spy = jest.spyOn(spendingLimitParams, 'createAddDelegateTx')
    await createNewSpendingLimitTx(mockData, [], '4', mockChain, mockModules, true, 18)

    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('does not create a tx to add a delegate if beneficiary is already a delegate', async () => {
    const mockSpendingLimits: SpendingLimitState[] = [
      {
        beneficiary: ZERO_ADDRESS,
        token: { address: '0x10', decimals: 18, symbol: 'TST' },
        amount: '1',
        resetTimeMin: '0',
        lastResetMin: '0',
        nonce: '0',
        spent: '1',
      },
    ]

    const spy = jest.spyOn(spendingLimitParams, 'createAddDelegateTx')
    await createNewSpendingLimitTx(mockData, mockSpendingLimits, '4', mockChain, mockModules, true, 18)

    expect(spy).not.toHaveBeenCalled()
  })

  it('creates a tx to reset an existing allowance if some of the allowance was already spent', async () => {
    const existingSpendingLimitMock = {
      beneficiary: ZERO_ADDRESS,
      token: { address: '0x10', decimals: 18, symbol: 'TST' },
      amount: '1',
      resetTimeMin: '0',
      lastResetMin: '0',
      nonce: '0',
      spent: '1',
    }

    const spy = jest.spyOn(spendingLimitParams, 'createResetAllowanceTx')
    await createNewSpendingLimitTx(mockData, [], '4', mockChain, mockModules, true, 18, existingSpendingLimitMock)

    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('does not create a tx to reset an existing allowance if none was spent', async () => {
    const existingSpendingLimitMock = {
      beneficiary: ZERO_ADDRESS,
      token: { address: '0x10', decimals: 18, symbol: 'TST' },
      amount: '1',
      resetTimeMin: '0',
      lastResetMin: '0',
      nonce: '0',
      spent: '0',
    }

    const spy = jest.spyOn(spendingLimitParams, 'createResetAllowanceTx')
    await createNewSpendingLimitTx(mockData, [], '4', mockChain, mockModules, true, 18, existingSpendingLimitMock)

    expect(spy).not.toHaveBeenCalled()
  })

  it('creates a tx to set the allowance', async () => {
    const spy = jest.spyOn(spendingLimitParams, 'createSetAllowanceTx')
    await createNewSpendingLimitTx(mockData, [], '4', mockChain, mockModules, true, 18)

    expect(spy).toHaveBeenCalled()
  })
  it('encodes all txs as a single multiSend tx', async () => {
    const spy = jest.spyOn(txSender, 'createMultiSendCallOnlyTx')
    await createNewSpendingLimitTx(mockData, [], '4', mockChain, mockModules, true, 18)

    expect(spy).toHaveBeenCalled()
  })

  describe('module version selection', () => {
    const V1_CHAIN_ID = '1'
    const V1_ADDRESS = '0x691f59471Bfd2B7d639DCF74671a2d648ED1E331'
    const V010_ADDRESS = '0xCFbFaC74C26F8647cBDb8c5caf80BB5b32E43134'

    it('enables AllowanceModule v1.0.0 for a new spending limit on a v1.0.0 chain', async () => {
      const setAllowanceSpy = jest.spyOn(spendingLimitParams, 'createSetAllowanceTx')
      await createNewSpendingLimitTx(mockData, [], V1_CHAIN_ID, mockChain, [], true, 18)

      expect(mockCreateEnableModuleTx).toHaveBeenCalledWith(V1_ADDRESS)
      expect(setAllowanceSpy.mock.calls[0][5]).toBe(V1_ADDRESS)
    })

    it('enables a v0.1.x module for a Safe older than 1.1.1', async () => {
      ;(mockSDK.getContractVersion as jest.Mock).mockReturnValue('1.0.0')
      await createNewSpendingLimitTx(mockData, [], V1_CHAIN_ID, mockChain, [], true, 18)

      expect(mockCreateEnableModuleTx).toHaveBeenCalledWith(V010_ADDRESS)
    })

    it('keeps using an already enabled v0.1.x module', async () => {
      const setAllowanceSpy = jest.spyOn(spendingLimitParams, 'createSetAllowanceTx')
      await createNewSpendingLimitTx(mockData, [], V1_CHAIN_ID, mockChain, [{ value: V010_ADDRESS }], true, 18)

      expect(mockCreateEnableModuleTx).not.toHaveBeenCalled()
      expect(setAllowanceSpy.mock.calls[0][5]).toBe(V010_ADDRESS)
    })
  })
})
