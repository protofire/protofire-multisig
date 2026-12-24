import { act, renderHook } from '@testing-library/react'
import { faker } from '@faker-js/faker'
import { TxEvent, txDispatch } from '@/services/tx/txEvents'
import { resetHintsStorage, useTxCreatedAt } from '../services/hintStorage'
import { useIsHintsEnabled } from './useIsHintsEnabled'
import { useTrackTxCreation } from './useTrackTxCreation'

jest.mock('./useIsHintsEnabled', () => ({ useIsHintsEnabled: jest.fn() }))

const CHAIN_ID = '1'
const NOW = 1_700_000_000_000

describe('useTrackTxCreation', () => {
  const safeAddress = faker.finance.ethereumAddress()

  const dispatchProposed = () =>
    act(() =>
      txDispatch(TxEvent.PROPOSED, { txId: faker.string.hexadecimal(), nonce: 1, chainId: CHAIN_ID, safeAddress }),
    )

  const getCreatedAt = () => renderHook(() => useTxCreatedAt(CHAIN_ID, safeAddress)).result.current

  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(Date, 'now').mockReturnValue(NOW)
    jest.spyOn(console, 'info').mockImplementation(() => {})
    act(() => resetHintsStorage())
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('records proposed transactions when hints are enabled', () => {
    ;(useIsHintsEnabled as jest.Mock).mockReturnValue(true)
    renderHook(() => useTrackTxCreation())

    dispatchProposed()
    dispatchProposed()

    expect(getCreatedAt()).toEqual([NOW, NOW])
  })

  it('records nested Safe transactions for the nested Safe', () => {
    ;(useIsHintsEnabled as jest.Mock).mockReturnValue(true)
    renderHook(() => useTrackTxCreation())

    act(() =>
      txDispatch(TxEvent.NESTED_SAFE_TX_CREATED, {
        groupKey: faker.string.alphanumeric(8),
        chainId: CHAIN_ID,
        safeAddress,
        parentSafeAddress: faker.finance.ethereumAddress(),
        txHashOrParentSafeTxHash: faker.string.hexadecimal({ length: 64 }),
      }),
    )

    expect(getCreatedAt()).toEqual([NOW])
  })

  it.each([false, undefined])('records nothing when hints are %s', (enabled) => {
    ;(useIsHintsEnabled as jest.Mock).mockReturnValue(enabled)
    renderHook(() => useTrackTxCreation())

    dispatchProposed()

    expect(getCreatedAt()).toEqual([])
  })

  it('stops recording after unmount', () => {
    ;(useIsHintsEnabled as jest.Mock).mockReturnValue(true)
    const { unmount } = renderHook(() => useTrackTxCreation())
    unmount()

    dispatchProposed()

    expect(getCreatedAt()).toEqual([])
  })
})
