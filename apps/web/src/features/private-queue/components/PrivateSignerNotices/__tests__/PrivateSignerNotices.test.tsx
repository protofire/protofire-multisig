import { render, screen } from '@/tests/test-utils'
import * as useChains from '@/hooks/useChains'
import useIsWrongChain from '@/hooks/useIsWrongChain'
import { chainBuilder } from '@/tests/builders/chains'
import type { PrivateSignerGate } from '../../../hooks/usePrivateSignerGate'
import PrivateSignerNotices from '../index'

jest.mock('@/hooks/useIsWrongChain', () => ({
  __esModule: true,
  default: jest.fn(() => false),
}))

jest.mock('@/components/tx-flow/features/RiskConfirmation', () => ({
  RiskConfirmation: () => null,
}))

const gate: PrivateSignerGate = {
  signer: null,
  isOwner: true,
  isEoa: true,
  eoaCheckError: undefined,
  retryEoaCheck: jest.fn(),
  canAct: false,
  needsRiskConfirmation: false,
  safeAnalysis: null,
}

describe('PrivateSignerNotices', () => {
  beforeEach(() => {
    jest.spyOn(useChains, 'useCurrentChain').mockReturnValue(chainBuilder().with({ chainName: 'Sepolia' }).build())
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('offers to switch the wallet network when the wallet is on another network', () => {
    jest.mocked(useIsWrongChain).mockReturnValue(true)

    render(<PrivateSignerNotices gate={gate} />)

    expect(screen.getByText('Change your wallet network')).toBeInTheDocument()
  })

  it('shows no network notice when the wallet is on the Safe network', () => {
    jest.mocked(useIsWrongChain).mockReturnValue(false)

    render(<PrivateSignerNotices gate={gate} />)

    expect(screen.queryByText('Change your wallet network')).not.toBeInTheDocument()
  })
})
