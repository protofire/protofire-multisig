import { Wallet } from 'ethers'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@/tests/test-utils'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import { chainBuilder } from '@/tests/builders/chains'
import * as useChains from '@/hooks/useChains'
import type { RootState } from '@/store'
import { AppRoutes } from '@/config/routes'
import { consumeCapturedPrivateLink } from '@/config/privateLinkCapture'
import { privateSafeKey } from '../../../utils/safeKey'
import { buildPrivateTxShareUrl, encodePrivateTxLink, payloadToJson } from '../../../services/linkCodec'
import { buildPrivateTxData, buildSignedPayload, payloadToRecord } from '../../../testing/signedPayload'
import type { PrivateTxRecord } from '../../../types'
import PrivateQueueSection from '../index'

const OWNER_A = new Wallet('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
const OWNER_B = new Wallet('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d')
const SAFE = '0xA77DE01e157f9f57C7c4A326eeE9C4874D0598b6'
const ERC20_TRANSFER_DATA =
  '0xa9059cbb000000000000000000000000111111111111111111111111111111111111111100000000000000000000000000000000000000000000000000000000000003e8'
const INVALID_LINK = 'This link is not a valid private transaction link.'

const signedRecord = (nonce: number, signers: Wallet[], data = '0x'): PrivateTxRecord =>
  payloadToRecord(
    buildSignedPayload({
      chainId: '1',
      safe: SAFE,
      safeVersion: '1.4.1',
      tx: buildPrivateTxData({ nonce, data, value: data === '0x' ? '1' : '0' }),
      signers,
    }),
    nonce,
  )

const renderSection = (records: PrivateTxRecord[], { chainsLoading = false, historyTxIds = [] as string[] } = {}) => {
  const safe = extendedSafeInfoBuilder()
    .with({
      address: { value: SAFE },
      chainId: '1',
      nonce: 3,
      threshold: 2,
      version: '1.4.1',
      deployed: true,
      owners: [{ value: OWNER_A.address }, { value: OWNER_B.address }],
    })
    .build()
  const chain = chainBuilder().with({ chainId: '1', shortName: 'eth' }).build()
  jest
    .spyOn(useChains, 'default')
    .mockReturnValue(chainsLoading ? { configs: [], loading: true } : { configs: [chain], loading: false })
  const push = jest.fn(() => Promise.resolve(true))

  render(<PrivateQueueSection />, {
    routerProps: { query: { safe: `eth:${SAFE}` }, push },
    initialReduxState: {
      safeInfo: { data: safe, loading: false, loaded: true },
      txHistory: {
        data: {
          results: historyTxIds.map((id) => ({
            type: 'TRANSACTION',
            conflictType: 'None',
            transaction: { id },
          })),
        },
        loading: false,
        loaded: true,
      },
      privateQueue: {
        modes: { [privateSafeKey('1', SAFE)]: 'links' },
        txs: { [privateSafeKey('1', SAFE)]: Object.fromEntries(records.map((r) => [r.safeTxHash, r])) },
      },
    } as unknown as Partial<RootState>,
  })

  return { push }
}

describe('PrivateQueueSection', () => {
  afterEach(() => {
    cleanup()
    window.localStorage.clear()
    jest.restoreAllMocks()
    delete window.__safePrivateLink
  })

  it('shows an outdated transaction found in the history as executed', () => {
    const executed = signedRecord(2, [OWNER_A])
    const outdated = signedRecord(1, [OWNER_A])

    renderSection([executed, outdated], { historyTxIds: [`multisig_${SAFE}_${executed.safeTxHash}`] })

    const statuses = screen.getAllByTestId('private-tx-status').map((chip) => chip.textContent)
    expect(statuses).toEqual(expect.arrayContaining(['Executed', 'Outdated']))
  })

  it('shows the empty state', () => {
    renderSection([])

    expect(screen.getByText('Private queue')).toBeInTheDocument()
    expect(screen.getByText('No private transactions in this browser yet.')).toBeInTheDocument()
    expect(screen.getByTestId('private-queue-section')).toHaveAttribute('data-dd-privacy', 'hidden')
  })

  it('lists transactions sorted by nonce with method, signatures and status', () => {
    renderSection([
      signedRecord(5, [OWNER_A]),
      signedRecord(3, [OWNER_A, OWNER_B], ERC20_TRANSFER_DATA),
      signedRecord(2, [OWNER_A]),
      signedRecord(4, [OWNER_A]),
    ])

    const rows = screen.getAllByTestId('private-queue-row')
    expect(rows.map((row) => within(row).getByTestId('private-queue-nonce').textContent)).toEqual(['2', '3', '4', '5'])

    expect(within(rows[0]).getByText('Outdated')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Ready to execute')).toBeInTheDocument()
    expect(within(rows[1]).getByText('transfer')).toBeInTheDocument()
    expect(within(rows[1]).getByText('2/2')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Future nonce')).toBeInTheDocument()
    expect(within(rows[2]).getByText('1/2')).toBeInTheDocument()
    expect(within(rows[3]).getByText('Native transfer')).toBeInTheDocument()
  })

  it('shows awaiting signatures for the current nonce below the threshold', () => {
    renderSection([signedRecord(3, [OWNER_A])])

    expect(screen.getByText('Awaiting signatures')).toBeInTheDocument()
  })

  it('opens the details page by the local id, never by the hash', () => {
    const record = { ...signedRecord(3, [OWNER_A]), localId: 'c0ffee'.padEnd(32, '0') }
    const { push } = renderSection([record])

    fireEvent.click(screen.getByTestId('private-queue-row'))

    expect(push).toHaveBeenCalledWith({
      pathname: AppRoutes.transactions.private,
      query: { safe: `eth:${SAFE}`, id: record.localId },
    })
    expect(JSON.stringify(push.mock.calls)).not.toContain(record.safeTxHash.slice(2))
  })

  it('assigns a local id to a stored record without one before opening it', async () => {
    const record = signedRecord(3, [OWNER_A])
    const { push } = renderSection([record])

    await waitFor(() => {
      fireEvent.click(screen.getByTestId('private-queue-row'))
      expect(push).toHaveBeenCalledWith({
        pathname: AppRoutes.transactions.private,
        query: { safe: `eth:${SAFE}`, id: expect.stringMatching(/^[0-9a-f]{32}$/) },
      })
    })
    expect(JSON.stringify(push.mock.calls)).not.toContain(record.safeTxHash.slice(2))
  })

  it('rejects an invalid pasted link', async () => {
    const { push } = renderSection([])

    fireEvent.change(screen.getByLabelText('Paste a private link or .json'), { target: { value: 'nonsense' } })
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))

    expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument()
    expect(push).not.toHaveBeenCalled()
    expect(consumeCapturedPrivateLink()).toBeUndefined()
  })

  it.each([
    [
      'a link',
      async (payload: Parameters<typeof encodePrivateTxLink>[0]) =>
        buildPrivateTxShareUrl('https://app.safe.global', 'eth', await encodePrivateTxLink(payload)),
    ],
    ['a .json', async (payload: Parameters<typeof encodePrivateTxLink>[0]) => payloadToJson(payload)],
  ])('hands %s over to the import page without putting it in the URL', async (_, toInput) => {
    const { push } = renderSection([])
    const payload = buildSignedPayload({
      chainId: '1',
      safe: SAFE,
      safeVersion: '1.4.1',
      tx: buildPrivateTxData({ nonce: 3 }),
      signers: [OWNER_A],
    })
    const input = await toInput(payload)

    fireEvent.change(screen.getByLabelText('Paste a private link or .json'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith({ pathname: AppRoutes.privateQueue.import, query: { chain: 'eth' } }),
    )
    expect(consumeCapturedPrivateLink()).toBe(input)
  })

  const pasteAndImport = (value: string) => {
    fireEvent.change(screen.getByLabelText('Paste a private link or .json'), { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))
  }

  const ownerPayload = (chainId = '1') =>
    buildSignedPayload({
      chainId,
      safe: SAFE,
      safeVersion: '1.4.1',
      tx: buildPrivateTxData({ nonce: 3 }),
      signers: [OWNER_A],
    })

  it('rejects a pasted link whose chain differs from the chain of its transaction', async () => {
    const { push } = renderSection([])

    pasteAndImport(buildPrivateTxShareUrl('https://app.safe.global', 'gno', await encodePrivateTxLink(ownerPayload())))

    expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument()
    expect(push).not.toHaveBeenCalled()
  })

  it('tells when the network of the transaction is not available', async () => {
    const { push } = renderSection([])

    pasteAndImport(payloadToJson(ownerPayload('424242')))

    expect(await screen.findByText('Private queue is not available on this network.')).toBeInTheDocument()
    expect(push).not.toHaveBeenCalled()
  })

  it('waits for the network list before importing', () => {
    renderSection([], { chainsLoading: true })

    fireEvent.change(screen.getByLabelText('Paste a private link or .json'), { target: { value: 'v1.abc' } })

    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
  })
})
