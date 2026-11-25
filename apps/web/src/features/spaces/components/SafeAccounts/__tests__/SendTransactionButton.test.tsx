import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useRouter } from 'next/router'
import { TxModalContext, type TxModalContextType } from '@/components/tx-flow'
import { useChain } from '@/hooks/useChains'
import useWallet from '@/hooks/wallets/useWallet'
import { chainBuilder } from '@/tests/builders/chains'
import type { SafeOverview } from '@safe-global/store/gateway/AUTO_GENERATED/safes'
import SendTransactionButton from '../SendTransactionButton'

jest.mock('next/router', () => ({ useRouter: jest.fn() }))
jest.mock('@/hooks/useChains', () => ({ useChain: jest.fn() }))
jest.mock('@/hooks/wallets/useWallet', () => jest.fn())
jest.mock('@/services/analytics')
jest.mock('@/services/analytics/gtm')
jest.mock('@/components/tx-flow/flows', () => ({ TokenTransferFlow: () => null }))

const OWNER = '0x0000000000000000000000000000000000000001'
const SAFE_ADDRESS = '0x0000000000000000000000000000000000000002'
const TRON_CHAIN_ID = '728126428'

const safe = {
  address: { value: SAFE_ADDRESS },
  chainId: TRON_CHAIN_ID,
  owners: [{ value: OWNER }],
} as unknown as SafeOverview

describe('SendTransactionButton', () => {
  const replace = jest.fn()
  const setTxFlow = jest.fn()

  const renderButton = () =>
    render(
      <TxModalContext.Provider value={{ setTxFlow } as unknown as TxModalContextType}>
        <SendTransactionButton safe={safe} />
      </TxModalContext.Provider>,
    )

  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(useRouter).mockReturnValue({ pathname: '/spaces', query: { spaceId: '1' }, replace } as never)
    jest.mocked(useWallet).mockReturnValue({ address: OWNER } as never)
  })

  it('opens the Safe on its chain with the CGW shortName', async () => {
    jest.mocked(useChain).mockReturnValue(chainBuilder().with({ chainId: TRON_CHAIN_ID, shortName: 'trx' }).build())

    renderButton()
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(setTxFlow).toHaveBeenCalled())
    expect(useChain).toHaveBeenCalledWith(TRON_CHAIN_ID)
    expect(replace).toHaveBeenCalledWith({
      pathname: '/spaces',
      query: { spaceId: '1', safe: `trx:${SAFE_ADDRESS}`, chain: 'trx' },
    })
  })

  it('does not navigate when the chain has no shortName', async () => {
    jest.mocked(useChain).mockReturnValue(undefined)

    renderButton()
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(useChain).toHaveBeenCalled())
    expect(replace).not.toHaveBeenCalled()
    expect(setTxFlow).not.toHaveBeenCalled()
  })
})
