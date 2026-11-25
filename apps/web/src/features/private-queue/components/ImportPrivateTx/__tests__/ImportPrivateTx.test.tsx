import { StrictMode } from 'react'
import { JsonRpcProvider, Wallet } from 'ethers'
import { act, cleanup, configure, fireEvent, render, screen, waitFor } from '@/tests/test-utils'
import { server } from '@/tests/server'
import * as useChains from '@/hooks/useChains'
import { setWeb3ReadOnly } from '@/hooks/wallets/web3ReadOnly'
import { getStoreInstance, type RootState } from '@/store'
import { AppRoutes } from '@/config/routes'
import { privateSafeKey } from '../../../utils/safeKey'
import { encodePrivateTxLink } from '../../../services/linkCodec'
import { selectPrivateQueueMode, selectPrivateTxs } from '../../../store'
import { createSafeRpcHandler, type MockSafeChainState } from '../../../testing/safeRpc'
import { buildPrivateTxData, buildSignedPayload, payloadToRecord } from '../../../testing/signedPayload'
import type { PrivateTxLinkPayload, PrivateTxRecord } from '../../../types'
import ImportPrivateTx from '../index'

// on-chain reads go through MSW, which is slow when many suites run in parallel
configure({ asyncUtilTimeout: 5_000 })

const OWNER_A = new Wallet('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
const OWNER_B = new Wallet('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d')
const STRANGER = new Wallet('0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a')
const SAFE = '0xA77DE01e157f9f57C7c4A326eeE9C4874D0598b6'
const RPC_URL = 'http://rpc.import.test'
const CONFIRM_TEXT = 'This transaction was shared privately. Turn on the private queue for this Safe in this browser?'
const INVALID_LINK = 'This link is not a valid private transaction link.'
const NO_OWNER_SIGNATURE = 'This link has no valid owner signature.'

const CHAIN_STATE: MockSafeChainState = {
  version: '1.4.1',
  owners: [OWNER_A.address, OWNER_B.address],
  threshold: 2,
  nonce: 3,
}

const signedPayload = (signers: Wallet[], overrides: Partial<PrivateTxLinkPayload> = {}) => ({
  ...buildSignedPayload({
    chainId: '1',
    safe: SAFE,
    safeVersion: '1.4.1',
    tx: buildPrivateTxData({ nonce: 3 }),
    signers,
  }),
  ...overrides,
})

type Setup = {
  link?: string
  mode?: 'off' | 'links'
  stored?: PrivateTxLinkPayload
  storedLocalId?: string
  chainState?: MockSafeChainState
  hash?: string
  strict?: boolean
}

let rpcProvider: JsonRpcProvider | undefined

const setup = ({
  link,
  mode = 'off',
  stored,
  storedLocalId,
  chainState = CHAIN_STATE,
  hash = '',
  strict = false,
}: Setup) => {
  window.history.replaceState(null, '', `/private-queue/import?chain=eth${hash}`)
  if (link !== undefined) window.__safePrivateLink = link

  jest.spyOn(useChains, 'useHasFeature').mockReturnValue(true)
  server.use(createSafeRpcHandler(RPC_URL, '1', chainState))
  rpcProvider = new JsonRpcProvider(RPC_URL, 1, { staticNetwork: true, batchMaxCount: 1 })
  setWeb3ReadOnly(rpcProvider)

  const replace = jest.fn(() => Promise.resolve(true))
  const key = privateSafeKey('1', SAFE)
  const storedRecord = stored ? { ...payloadToRecord(stored), localId: storedLocalId } : undefined

  render(
    strict ? (
      <StrictMode>
        <ImportPrivateTx />
      </StrictMode>
    ) : (
      <ImportPrivateTx />
    ),
    {
      routerProps: { pathname: AppRoutes.privateQueue.import, query: { chain: 'eth' }, replace },
      initialReduxState: {
        privateQueue: {
          modes: mode === 'links' ? { [key]: 'links' } : {},
          txs: storedRecord ? { [key]: { [storedRecord.safeTxHash]: storedRecord } } : {},
        },
      } as unknown as Partial<RootState>,
    },
  )

  const state = () => getStoreInstance().getState()
  return {
    replace,
    storedTxs: () => selectPrivateTxs(state(), '1', SAFE),
    mode: () => selectPrivateQueueMode(state(), '1', SAFE),
  }
}

const LOCAL_ID_RE = /^[0-9a-f]{32}$/

const expectDetailsOpened = async (replace: jest.Mock, storedTxs: () => PrivateTxRecord[]) => {
  await waitFor(() => expect(replace).toHaveBeenCalled())
  const [record] = storedTxs()
  expect(record.localId).toMatch(LOCAL_ID_RE)
  expect(replace).toHaveBeenCalledWith({
    pathname: AppRoutes.transactions.private,
    query: { safe: `eth:${SAFE}`, id: record.localId },
  })
  expect(JSON.stringify(replace.mock.calls)).not.toContain(record.safeTxHash.slice(2))
}

describe('ImportPrivateTx', () => {
  afterEach(() => {
    cleanup()
    window.localStorage.clear()
    jest.restoreAllMocks()
    setWeb3ReadOnly(undefined)
    rpcProvider?.destroy()
    delete window.__safePrivateLink
  })

  it('asks to turn on the private queue, then saves the transaction and opens its details', async () => {
    const payload = signedPayload([OWNER_A])
    const { replace, storedTxs, mode } = setup({ link: await encodePrivateTxLink(payload) })

    expect(await screen.findByText(CONFIRM_TEXT)).toBeInTheDocument()
    expect(storedTxs()).toHaveLength(0)
    expect(window.__safePrivateLink).toBeUndefined()

    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }))

    await expectDetailsOpened(replace, storedTxs)
    expect(mode()).toBe('links')
    expect(storedTxs()).toHaveLength(1)
    expect(Object.keys(storedTxs()[0].signatures)).toEqual([OWNER_A.address.toLowerCase()])
  })

  it('saves nothing when the user cancels', async () => {
    const { replace, storedTxs, mode } = setup({ link: await encodePrivateTxLink(signedPayload([OWNER_A])) })

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(mode()).toBe('off')
    expect(storedTxs()).toHaveLength(0)
  })

  it('shows an error and saves nothing for a link without a valid owner signature', async () => {
    const { storedTxs, replace } = setup({ link: await encodePrivateTxLink(signedPayload([STRANGER])), mode: 'links' })

    expect(await screen.findByText(NO_OWNER_SIGNATURE)).toBeInTheDocument()
    expect(storedTxs()).toHaveLength(0)
    expect(replace).not.toHaveBeenCalled()
  })

  it.each([
    ['a broken link', 'v1.not-a-valid-payload'],
    ['no link', undefined],
  ])('shows the invalid link error for %s', async (_, link) => {
    const { storedTxs } = setup({ link })

    expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument()
    expect(storedTxs()).toHaveLength(0)
  })

  it('shows the invalid link error for an amount above uint256 max', async () => {
    const payload = signedPayload([OWNER_A])
    const tooBig = { ...payload, tx: { ...payload.tx, value: '9'.repeat(78) } }
    const { storedTxs } = setup({ link: await encodePrivateTxLink(tooBig), mode: 'links' })

    expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument()
    expect(storedTxs()).toHaveLength(0)
  })

  it('rejects a link whose chain differs from the chain in the URL', async () => {
    const payload = signedPayload([OWNER_A], { chainId: '100' })
    const { storedTxs } = setup({ link: await encodePrivateTxLink(payload), mode: 'links' })

    expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument()
    expect(storedTxs()).toHaveLength(0)
  })

  it('rejects a link whose Safe version differs from the on-chain version', async () => {
    const { storedTxs } = setup({
      link: await encodePrivateTxLink(signedPayload([OWNER_A])),
      mode: 'links',
      chainState: { ...CHAIN_STATE, version: '1.3.0' },
    })

    expect(
      await screen.findByText('This link was created for a different Safe version. Ask the sender to share it again.'),
    ).toBeInTheDocument()
    expect(storedTxs()).toHaveLength(0)
  })

  it('merges the signatures of a repeated import', async () => {
    const first = signedPayload([OWNER_A])
    const second = signedPayload([OWNER_B])
    const { replace, storedTxs } = setup({ link: await encodePrivateTxLink(second), mode: 'links', stored: first })

    await expectDetailsOpened(replace, storedTxs)
    expect(screen.queryByText(CONFIRM_TEXT)).not.toBeInTheDocument()
    expect(storedTxs()).toHaveLength(1)
    expect(Object.keys(storedTxs()[0].signatures).sort()).toEqual(
      [OWNER_A.address.toLowerCase(), OWNER_B.address.toLowerCase()].sort(),
    )
  })

  it('opens the details of a stored record by its existing local id', async () => {
    const localId = 'ab'.repeat(16)
    const first = signedPayload([OWNER_A])
    const { replace } = setup({
      link: await encodePrivateTxLink(signedPayload([OWNER_B])),
      mode: 'links',
      stored: first,
      storedLocalId: localId,
    })

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith({
        pathname: AppRoutes.transactions.private,
        query: { safe: `eth:${SAFE}`, id: localId },
      }),
    )
  })

  it('reads and strips the URL fragment after client-side navigation', async () => {
    const payload = signedPayload([OWNER_A])
    const { replace, storedTxs } = setup({ hash: `#${await encodePrivateTxLink(payload)}`, mode: 'links' })

    expect(window.location.hash).toBe('')
    await expectDetailsOpened(replace, storedTxs)
  })

  it('imports a link pasted into the address bar of the open import page', async () => {
    const { replace, storedTxs } = setup({ link: 'v1.broken', mode: 'links' })
    expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument()

    const fragment = await encodePrivateTxLink(signedPayload([OWNER_A]))
    act(() => {
      window.history.replaceState(null, '', `/private-queue/import?chain=eth#${fragment}`)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })

    expect(window.location.hash).toBe('')
    await expectDetailsOpened(replace, storedTxs)
  })

  it('takes the link once in an effect, also under strict mode', async () => {
    const payload = signedPayload([OWNER_A])
    setup({ link: await encodePrivateTxLink(payload), strict: true })

    expect(await screen.findByText(CONFIRM_TEXT)).toBeInTheDocument()
    expect(window.__safePrivateLink).toBeUndefined()
  })

  it('offers a way back to the transactions of the Safe after an error', async () => {
    setup({ link: await encodePrivateTxLink(signedPayload([STRANGER])), mode: 'links' })

    const back = await screen.findByRole('link', { name: 'Back to transactions' })
    expect(back.getAttribute('href')).toContain(AppRoutes.transactions.queue)
    expect(decodeURIComponent(back.getAttribute('href') ?? '')).toContain(`eth:${SAFE}`)
  })

  it('offers a way back to the accounts when the link cannot be read', async () => {
    setup({ link: 'v1.broken' })

    const back = await screen.findByRole('link', { name: 'Back to accounts' })
    expect(back.getAttribute('href')).toContain(AppRoutes.welcome.accounts)
  })
})
