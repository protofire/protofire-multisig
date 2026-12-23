import { utils as tronWebUtils } from 'tronweb'
import { act, fireEvent, render, screen } from '@/tests/test-utils'
import useChainId from '@/hooks/useChainId'
import useSafeAddress from '@/hooks/useSafeAddress'
import DepositSteps from '.'

jest.mock('@/hooks/useChainId', () => ({
  __esModule: true,
  default: jest.fn(),
}))

jest.mock('@/hooks/useSafeAddress', () => ({
  __esModule: true,
  default: jest.fn(),
}))

const TRON_MAINNET_ID = '728126428'
const HEX_SAFE_ADDRESS = '0xa614f803B6FD780986A42c78Ec9c7f77e6DeD13C'
const BASE58_SAFE_ADDRESS = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'

describe('DepositSteps', () => {
  const writeText = jest.fn(() => Promise.resolve())

  beforeEach(() => {
    jest.mocked(useSafeAddress).mockReturnValue(HEX_SAFE_ADDRESS)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    writeText.mockClear()
    // TronWeb's address codec doesn't run under jsdom, as in utils/__tests__/tron.test.ts
    jest.spyOn(tronWebUtils.address, 'fromHex').mockReturnValue(BASE58_SAFE_ADDRESS)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('shows and copies the Safe address in base58 on Tron', async () => {
    jest.mocked(useChainId).mockReturnValue(TRON_MAINNET_ID)

    render(<DepositSteps mode="swap" />)

    expect(screen.getByText(BASE58_SAFE_ADDRESS)).toBeInTheDocument()
    expect(screen.queryByText(HEX_SAFE_ADDRESS)).not.toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy Safe address' }))
    })

    expect(tronWebUtils.address.fromHex).toHaveBeenCalledWith('41' + HEX_SAFE_ADDRESS.slice(2))
    expect(writeText).toHaveBeenCalledWith(BASE58_SAFE_ADDRESS)
  })

  it('does not show the Safe address in bridge mode', () => {
    jest.mocked(useChainId).mockReturnValue(TRON_MAINNET_ID)

    render(<DepositSteps mode="bridge" />)

    expect(screen.queryByText(BASE58_SAFE_ADDRESS)).not.toBeInTheDocument()
    expect(screen.getByText('Enter a recipient address you control on the destination network')).toBeInTheDocument()
  })
})
