import type { ReactElement } from 'react'
import { faker } from '@faker-js/faker'
import type Safe from '@safe-global/protocol-kit'
import { fireEvent, render, screen } from '@/tests/test-utils'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import { TxModalContext, type TxModalContextType } from '@/components/tx-flow'
import { TokenTransferFlow } from '@/components/tx-flow/flows'
import { useSafeSDK } from '@/hooks/coreSDK/safeCoreSDK'
import useIsSafeOwner from '@/hooks/useIsSafeOwner'
import { useIsWalletProposer } from '@/hooks/useProposers'
import { useIsNestedSafeOwner } from '@/hooks/useIsNestedSafeOwner'
import useWallet from '@/hooks/wallets/useWallet'
import type { ConnectedWallet } from '@/hooks/wallets/useOnboard'
import CreateTransferButton from '.'

jest.mock('@/hooks/wallets/useWallet', () => ({
  __esModule: true,
  default: jest.fn(),
}))

jest.mock('@/hooks/useIsSafeOwner', () => ({
  __esModule: true,
  default: jest.fn(),
}))

jest.mock('@/hooks/useProposers', () => ({
  __esModule: true,
  useIsWalletProposer: jest.fn(),
}))

jest.mock('@/hooks/useIsNestedSafeOwner', () => ({
  __esModule: true,
  useIsNestedSafeOwner: jest.fn(() => false),
}))

jest.mock('@/features/spending-limits', () => ({
  ...jest.requireActual('@/features/spending-limits'),
  useIsOnlySpendingLimitBeneficiary: jest.fn(() => false),
}))

jest.mock('@/hooks/useIsWrongChain', () => ({
  __esModule: true,
  default: jest.fn(() => false),
}))

jest.mock('@/hooks/useSafeInfo', () => ({
  __esModule: true,
  default: jest.fn(() => {
    const safeAddress = faker.finance.ethereumAddress()
    return {
      safeAddress,
      safeLoaded: true,
      safe: extendedSafeInfoBuilder()
        .with({ address: { value: safeAddress } })
        .with({ deployed: true })
        .build(),
    }
  }),
}))

jest.mock('@/hooks/coreSDK/safeCoreSDK')

const mockUseWallet = jest.mocked(useWallet)
const mockUseIsSafeOwner = jest.mocked(useIsSafeOwner)
const mockUseIsWalletProposer = jest.mocked(useIsWalletProposer)
const mockUseIsNestedSafeOwner = jest.mocked(useIsNestedSafeOwner)
const mockUseSafeSdk = jest.mocked(useSafeSDK)

const connectedWallet: ConnectedWallet = {
  address: faker.finance.ethereumAddress(),
  chainId: '728126428',
  label: 'MetaMask',
  provider: {} as ConnectedWallet['provider'],
}

const setupWallet = ({
  wallet = connectedWallet,
  isOwner = false,
  isProposer = false,
}: {
  wallet?: ConnectedWallet | null
  isOwner?: boolean
  isProposer?: boolean
}) => {
  mockUseWallet.mockReturnValue(wallet)
  mockUseIsSafeOwner.mockReturnValue(isOwner)
  mockUseIsWalletProposer.mockReturnValue(isProposer)
}

const renderButton = () => {
  const setTxFlow = jest.fn<void, Parameters<TxModalContextType['setTxFlow']>>()

  render(
    <TxModalContext.Provider value={{ txFlow: undefined, setTxFlow, setFullWidth: jest.fn() }}>
      <CreateTransferButton />
    </TxModalContext.Provider>,
  )

  return { setTxFlow, button: screen.getByTestId('simpleswap-create-transfer') }
}

describe('CreateTransferButton', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockUseSafeSdk.mockReturnValue({} as Safe)
    mockUseIsNestedSafeOwner.mockReturnValue(false)
  })

  it('is enabled for a Safe owner and opens the token transfer flow', () => {
    setupWallet({ isOwner: true })

    const { button, setTxFlow } = renderButton()

    expect(button).toBeEnabled()

    fireEvent.click(button)

    expect(setTxFlow).toHaveBeenCalledTimes(1)
    const flow = setTxFlow.mock.calls[0][0] as ReactElement
    expect(flow.type).toBe(TokenTransferFlow)
  })

  it('is enabled for a proposer who is not an owner', () => {
    setupWallet({ isOwner: false, isProposer: true })

    const { button } = renderButton()

    expect(button).toBeEnabled()
  })

  it('is disabled for a connected wallet that is neither owner nor proposer', () => {
    setupWallet({ isOwner: false, isProposer: false })

    const { button, setTxFlow } = renderButton()

    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(setTxFlow).not.toHaveBeenCalled()
  })

  it('is disabled when no wallet is connected', () => {
    setupWallet({ wallet: null, isOwner: false, isProposer: false })

    const { button } = renderButton()

    expect(button).toBeDisabled()
  })
})
