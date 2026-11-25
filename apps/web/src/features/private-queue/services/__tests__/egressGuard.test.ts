import { http, HttpResponse } from 'msw'
import { faker } from '@faker-js/faker'
import { Interface } from 'ethers'
import { encodeMultiSendData } from '@safe-global/protocol-kit/dist/src/utils'
import { checksumAddress } from '@safe-global/utils/utils/addresses'
import { server } from '@/tests/server'
import { GATEWAY_URL } from '@/config/gateway'
import { makeStore } from '@/store'
import { setRpc } from '@/store/settingsSlice'
import { addTx } from '@/store/batchSlice'
import { txQueueSlice } from '@/store/txQueueSlice'
import { txHistorySlice } from '@/store/txHistorySlice'
import { safeInfoSlice } from '@/store/safeInfoSlice'
import { chainBuilder } from '@/tests/builders/chains'
import { safeTxSummaryBuilder } from '@/tests/builders/safeTx'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { apiSliceWithChainsConfig } from '@safe-global/store/gateway/chains'
import type { TransactionItem, TransactionQueuedItem } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { setPrivateQueueMode, upsertPrivateTx } from '../../store'
import type { PrivateTxRecord } from '../../types'
import { PrivateQueueEgressError, buildEgressPolicy, installEgressGuard, type EgressPolicy } from '../egressGuard'
import { isEgressGuardActive } from '@/services/observability/egressGuardStatus'
import type * as SentryModule from '@sentry/react'
import type { EventEnvelope } from '@sentry/types'

const SAFE = checksumAddress(faker.finance.ethereumAddress())
const OTHER_SAFE = checksumAddress(faker.finance.ethereumAddress())
const SECRET = 'a9059cbb000000000000000000000000' + 'ab'.repeat(32)
const RPC_ORIGIN = 'https://private-rpc.example.com'
const CGW_PROPOSE = `${GATEWAY_URL}/v1/chains/1/transactions/${SAFE}/propose`
const CGW_OTHER = `${GATEWAY_URL}/v1/chains/1/about/echo`
const CGW_PREVIEW = `${GATEWAY_URL}/v1/chains/1/transactions/${SAFE.toLowerCase()}/preview`

const policy: EgressPolicy = {
  secrets: [SECRET],
  allowedOrigins: [RPC_ORIGIN],
  blockedPathPatterns: [new RegExp(`/transactions/${SAFE}/(propose|preview)`, 'i')],
  publicProposals: [],
}

const bodyWithSecret = JSON.stringify({ data: `0x${SECRET.toUpperCase()}` })

const spyHandler = (method: 'get' | 'post', url: string) => {
  const spy = jest.fn()
  server.use(
    http[method](url, () => {
      spy()
      return HttpResponse.json({ ok: true })
    }),
  )
  return spy
}

describe('installEgressGuard', () => {
  let uninstall: (() => void) | undefined
  let warn: jest.SpyInstance

  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    uninstall?.()
    uninstall = undefined
    warn.mockRestore()
  })

  describe('fetch', () => {
    it('rejects a request carrying a secret to a non-allowed origin without reaching the network', async () => {
      const spy = spyHandler('post', CGW_OTHER)
      uninstall = installEgressGuard(() => policy)

      await expect(fetch(CGW_OTHER, { method: 'POST', body: bodyWithSecret })).rejects.toBeInstanceOf(
        PrivateQueueEgressError,
      )
      expect(spy).not.toHaveBeenCalled()
      expect(warn).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(warn.mock.calls)).not.toContain(SECRET)
      expect(JSON.stringify(warn.mock.calls)).not.toContain(GATEWAY_URL)
    })

    it('lets the same body through to an allowed RPC origin', async () => {
      const spy = spyHandler('post', `${RPC_ORIGIN}/v1/key`)
      uninstall = installEgressGuard(() => policy)

      const response = await fetch(`${RPC_ORIGIN}/v1/key`, { method: 'POST', body: bodyWithSecret })

      expect(response.ok).toBe(true)
      expect(spy).toHaveBeenCalledTimes(1)
      expect(warn).not.toHaveBeenCalled()
    })

    it('blocks a secret in the URL', async () => {
      const spy = spyHandler('get', CGW_OTHER)
      uninstall = installEgressGuard(() => policy)

      await expect(fetch(`${CGW_OTHER}?q=${SECRET}`)).rejects.toBeInstanceOf(PrivateQueueEgressError)
      expect(spy).not.toHaveBeenCalled()
    })

    it('blocks a URL matching a blocked path pattern even without secrets', async () => {
      const spy = spyHandler('get', CGW_PREVIEW)
      uninstall = installEgressGuard(() => policy)

      await expect(fetch(CGW_PREVIEW)).rejects.toBeInstanceOf(PrivateQueueEgressError)
      await expect(fetch(CGW_PROPOSE, { method: 'POST', body: '{}' })).rejects.toBeInstanceOf(PrivateQueueEgressError)
      expect(spy).not.toHaveBeenCalled()
    })

    it('handles URL objects and Request objects with a body', async () => {
      const spy = spyHandler('post', CGW_OTHER)
      uninstall = installEgressGuard(() => policy)

      await expect(fetch(new URL(CGW_PREVIEW))).rejects.toBeInstanceOf(PrivateQueueEgressError)
      await expect(fetch(new Request(CGW_OTHER, { method: 'POST', body: bodyWithSecret }))).rejects.toBeInstanceOf(
        PrivateQueueEgressError,
      )
      await expect(fetch(CGW_OTHER, { method: 'POST', body: new Blob([bodyWithSecret]) })).rejects.toBeInstanceOf(
        PrivateQueueEgressError,
      )
      expect(spy).not.toHaveBeenCalled()
    })

    it('resolves relative URLs against the current location', async () => {
      const spy = spyHandler('post', `${window.location.origin}/relative`)
      uninstall = installEgressGuard(() => ({ ...policy, allowedOrigins: [] }))

      await expect(fetch('/relative', { method: 'POST', body: bodyWithSecret })).rejects.toBeInstanceOf(
        PrivateQueueEgressError,
      )
      expect(spy).not.toHaveBeenCalled()
    })

    it('lets unrelated requests through', async () => {
      const spy = spyHandler('post', CGW_OTHER)
      uninstall = installEgressGuard(() => policy)

      const response = await fetch(CGW_OTHER, { method: 'POST', body: '{"data":"0x1234"}' })

      expect(response.ok).toBe(true)
      expect(spy).toHaveBeenCalledTimes(1)
    })

    it('reads the latest policy on every request', async () => {
      const spy = spyHandler('post', CGW_OTHER)
      let current: EgressPolicy = { secrets: [], allowedOrigins: [], blockedPathPatterns: [], publicProposals: [] }
      uninstall = installEgressGuard(() => current)

      await fetch(CGW_OTHER, { method: 'POST', body: bodyWithSecret })
      current = policy
      await expect(fetch(CGW_OTHER, { method: 'POST', body: bodyWithSecret })).rejects.toBeInstanceOf(
        PrivateQueueEgressError,
      )
      expect(spy).toHaveBeenCalledTimes(1)
    })
  })

  it('marks the guard as active while installed', () => {
    expect(isEgressGuardActive()).toBe(false)
    uninstall = installEgressGuard(() => policy)
    expect(isEgressGuardActive()).toBe(true)
    uninstall()
    uninstall = undefined
    expect(isEgressGuardActive()).toBe(false)
  })

  describe('XMLHttpRequest', () => {
    const { open: realOpen, send: realSend } = XMLHttpRequest.prototype
    let originalOpen: jest.Mock
    let originalSend: jest.Mock

    // MSW wraps every XHR instance in a proxy that sees the request before the prototype methods run,
    // so the original methods are replaced with spies and the prototype is called directly.
    beforeEach(() => {
      originalOpen = jest.fn()
      originalSend = jest.fn()
      XMLHttpRequest.prototype.open = originalOpen
      XMLHttpRequest.prototype.send = originalSend
    })

    afterEach(() => {
      uninstall?.()
      uninstall = undefined
      XMLHttpRequest.prototype.open = realOpen
      XMLHttpRequest.prototype.send = realSend
    })

    const sendXhr = (url: string, body: string) => {
      const xhr = new XMLHttpRequest()
      const events: string[] = []
      xhr.addEventListener('error', () => events.push('error'))
      xhr.addEventListener('loadend', () => events.push('loadend'))
      XMLHttpRequest.prototype.open.call(xhr, 'POST', url, true)
      XMLHttpRequest.prototype.send.call(xhr, body)
      return events
    }

    it('fires error and never sends a request carrying a secret', async () => {
      uninstall = installEgressGuard(() => policy)

      const events = sendXhr(CGW_OTHER, bodyWithSecret)

      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(events).toEqual(['error', 'loadend'])
      expect(originalSend).not.toHaveBeenCalled()
      expect(warn).toHaveBeenCalledTimes(1)
    })

    it('blocks by path pattern', async () => {
      uninstall = installEgressGuard(() => policy)

      const events = sendXhr(CGW_PREVIEW, '')

      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(events).toEqual(['error', 'loadend'])
      expect(originalSend).not.toHaveBeenCalled()
    })

    it('sends to an allowed origin', () => {
      uninstall = installEgressGuard(() => policy)

      sendXhr(`${RPC_ORIGIN}/v1`, bodyWithSecret)

      expect(originalOpen).toHaveBeenCalledWith('POST', `${RPC_ORIGIN}/v1`, true)
      expect(originalSend).toHaveBeenCalledWith(bodyWithSecret)
    })
  })

  describe('sendBeacon', () => {
    let originalBeacon: jest.Mock

    beforeEach(() => {
      originalBeacon = jest.fn(() => true)
      Object.defineProperty(navigator, 'sendBeacon', { value: originalBeacon, configurable: true, writable: true })
    })

    afterEach(() => {
      Reflect.deleteProperty(navigator, 'sendBeacon')
    })

    it('returns false for a beacon carrying a secret', () => {
      uninstall = installEgressGuard(() => policy)

      expect(navigator.sendBeacon(CGW_OTHER, bodyWithSecret)).toBe(false)
      expect(navigator.sendBeacon(`${CGW_OTHER}?x=${SECRET}`)).toBe(false)
      expect(originalBeacon).not.toHaveBeenCalled()
    })

    it('forwards other beacons', () => {
      uninstall = installEgressGuard(() => policy)

      expect(navigator.sendBeacon(CGW_OTHER, 'hello')).toBe(true)
      expect(originalBeacon).toHaveBeenCalledWith(CGW_OTHER, 'hello')
    })
  })

  describe('uninstall', () => {
    it('restores the originals and lets everything through', async () => {
      const originalBeacon = jest.fn(() => true)
      Object.defineProperty(navigator, 'sendBeacon', { value: originalBeacon, configurable: true, writable: true })
      const originals = {
        fetch: window.fetch,
        open: XMLHttpRequest.prototype.open,
        send: XMLHttpRequest.prototype.send,
      }
      const spy = spyHandler('post', CGW_OTHER)

      installEgressGuard(() => policy)()

      expect(window.fetch).toBe(originals.fetch)
      expect(XMLHttpRequest.prototype.open).toBe(originals.open)
      expect(XMLHttpRequest.prototype.send).toBe(originals.send)
      expect(navigator.sendBeacon).toBe(originalBeacon)

      const response = await fetch(CGW_OTHER, { method: 'POST', body: bodyWithSecret })
      expect(response.ok).toBe(true)
      expect(spy).toHaveBeenCalledTimes(1)
      expect(navigator.sendBeacon(CGW_OTHER, bodyWithSecret)).toBe(true)
      Reflect.deleteProperty(navigator, 'sendBeacon')
    })

    it('is idempotent across repeated installs and uninstalls', async () => {
      const originalFetch = window.fetch
      const first = installEgressGuard(() => policy)
      const second = installEgressGuard(() => policy)

      first()
      first()
      await expect(fetch(CGW_PREVIEW)).rejects.toBeInstanceOf(PrivateQueueEgressError)

      second()
      expect(window.fetch).toBe(originalFetch)
    })
  })
})

describe('Sentry envelopes while the egress guard is installed', () => {
  const SENTRY_URL = 'https://sentry.example.com/api/1/envelope/'
  const envelopeWith = (message: string): EventEnvelope => [
    { event_id: 'abc', sent_at: new Date(0).toISOString() },
    [[{ type: 'event' }, { message }]],
  ]

  // the real Sentry SDK (mocked globally in jest.setup) and the guard must share one module registry
  const loadModules = async () => {
    jest.resetModules()
    jest.doMock('@sentry/react', () => jest.requireActual<typeof SentryModule>('@sentry/react'))
    const guard = await import('../egressGuard')
    const { sentryTransport } = await import('@/services/observability/providers/sentry')
    return { guard, sentryTransport }
  }

  afterEach(() => {
    jest.dontMock('@sentry/react')
    jest.restoreAllMocks()
  })

  it('blocks a whole envelope with private data and lets a clean one through', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const spy = spyHandler('post', SENTRY_URL)
    const { guard, sentryTransport } = await loadModules()
    const transport = sentryTransport({ url: SENTRY_URL, recordDroppedEvent: jest.fn() })
    const uninstall = guard.installEgressGuard(() => policy)

    try {
      await expect(transport.send(envelopeWith(`failed to send 0x${SECRET}`))).rejects.toBeInstanceOf(
        guard.PrivateQueueEgressError,
      )
      expect(spy).not.toHaveBeenCalled()

      await transport.send(envelopeWith('boom'))
      expect(spy).toHaveBeenCalledTimes(1)
    } finally {
      uninstall()
    }
  })
})

describe('buildEgressPolicy', () => {
  const record = (overrides: Partial<PrivateTxRecord> = {}): PrivateTxRecord => ({
    chainId: '1',
    safeAddress: SAFE,
    safeVersion: '1.4.1',
    safeTxHash: `0x${'CD'.repeat(32)}`,
    tx: {
      to: OTHER_SAFE,
      value: '0',
      data: `0x${SECRET.toUpperCase()}`,
      operation: 0,
      safeTxGas: '0',
      baseGas: '0',
      gasPrice: '0',
      gasToken: '0x0000000000000000000000000000000000000000',
      refundReceiver: '0x0000000000000000000000000000000000000000',
      nonce: 1,
    },
    signatures: {},
    createdAt: 1,
    ...overrides,
  })

  const setup = () => {
    const store = makeStore(undefined, { skipBroadcast: true })
    store.dispatch(setPrivateQueueMode({ chainId: '1', safeAddress: SAFE, mode: 'links' }))
    store.dispatch(upsertPrivateTx(record()))
    store.dispatch(
      upsertPrivateTx(record({ safeTxHash: `0x${'ef'.repeat(32)}`, tx: { ...record().tx, data: '0x', nonce: 2 } })),
    )
    store.dispatch(setPrivateQueueMode({ chainId: '5', safeAddress: OTHER_SAFE, mode: 'off' }))
    store.dispatch(
      upsertPrivateTx(record({ chainId: '5', safeAddress: OTHER_SAFE, safeTxHash: `0x${'11'.repeat(32)}` })),
    )
    store.dispatch(setRpc({ chainId: '1', rpc: `${RPC_ORIGIN}/v1/abc?key=1` }))
    store.dispatch(setRpc({ chainId: '5', rpc: 'https://other-rpc.example.com' }))
    return store
  }

  it('collects lowercase secrets of Safes in links mode only', () => {
    const { secrets } = buildEgressPolicy(setup().getState())

    expect(secrets).toEqual(expect.arrayContaining([SECRET, 'cd'.repeat(32), 'ef'.repeat(32)]))
    expect(secrets).not.toContain('11'.repeat(32))
    expect(secrets).not.toContain('')
    expect(secrets.every((secret) => secret === secret.toLowerCase() && !secret.startsWith('0x'))).toBe(true)
  })

  it('adds the first 64 characters of the captured link token', () => {
    const token = `v1.${'Ab'.repeat(60)}`

    const { secrets } = buildEgressPolicy(setup().getState(), token)

    expect(secrets).toContain(token.slice(0, 64).toLowerCase())
  })

  describe('MultiSend records', () => {
    const iface = new Interface([
      'function multiSend(bytes transactions)',
      'function transfer(address to, uint256 value)',
    ])
    const multiSend = (txs: Array<{ data: string }>) =>
      iface.encodeFunctionData('multiSend', [
        encodeMultiSendData(txs.map(({ data }) => ({ to: OTHER_SAFE, value: '0', data, operation: 0 }))),
      ])
    const innerData = iface.encodeFunctionData('transfer', [OTHER_SAFE, 11n])
    const nestedData = iface.encodeFunctionData('transfer', [SAFE, 22n])

    const withRecordData = (data: string) => {
      const store = setup()
      store.dispatch(upsertPrivateTx(record({ safeTxHash: `0x${'77'.repeat(32)}`, tx: { ...record().tx, data } })))
      return store
    }

    it('adds the calldata of every inner call, including nested MultiSends', () => {
      const data = multiSend([{ data: innerData }, { data: '0x' }, { data: multiSend([{ data: nestedData }]) }])

      const { secrets } = buildEgressPolicy(withRecordData(data).getState())

      expect(secrets).toEqual(
        expect.arrayContaining([data.slice(2), innerData.slice(2).toLowerCase(), nestedData.slice(2).toLowerCase()]),
      )
    })

    it('keeps the outer calldata of a MultiSend that cannot be decoded', () => {
      const malformed = `${iface.getFunction('multiSend')?.selector}${'ab'.repeat(40)}`

      const { secrets } = buildEgressPolicy(withRecordData(malformed).getState())

      expect(secrets).toContain(malformed.slice(2))
    })
  })

  it('does not turn bare function selectors into secrets', () => {
    const store = setup()
    const selectorOnlyHash = `0x${'99'.repeat(32)}`
    store.dispatch(
      upsertPrivateTx(record({ safeTxHash: selectorOnlyHash, tx: { ...record().tx, data: '0xD0E30DB0', nonce: 5 } })),
    )
    store.dispatch(
      addTx({
        chainId: '1',
        safeAddress: SAFE,
        txData: { to: OTHER_SAFE, value: '1', data: '0xd0e30db0', operation: 0 },
      }),
    )
    store.dispatch(
      addTx({
        chainId: '1',
        safeAddress: SAFE,
        txData: { to: OTHER_SAFE, value: '1', data: '0x2e1a7d4d00', operation: 0 },
      }),
    )

    const { secrets } = buildEgressPolicy(store.getState())

    expect(secrets).not.toContain('d0e30db0')
    expect(secrets).toContain('99'.repeat(32))
    expect(secrets).toContain('2e1a7d4d00')
  })

  it('adds the calldata of the draft batch of links-mode Safes only', () => {
    const store = setup()
    const draftData = `0x${'DA'.repeat(36)}`
    const otherDraftData = `0x${'0b'.repeat(36)}`
    const addDraft = (chainId: string, safeAddress: string, data: string) =>
      store.dispatch(addTx({ chainId, safeAddress, txData: { to: OTHER_SAFE, value: '0', data, operation: 0 } }))
    addDraft('1', SAFE.toLowerCase(), draftData)
    addDraft('1', SAFE, '0x1234')
    addDraft('1', SAFE, '0x')
    addDraft('5', OTHER_SAFE, otherDraftData)

    const { secrets } = buildEgressPolicy(store.getState())

    expect(secrets).toContain('da'.repeat(36))
    expect(secrets).not.toContain('0b'.repeat(36))
    expect(secrets).not.toContain('1234')
    expect(secrets).not.toContain('')
  })

  it('allows the custom RPC origins of the links-mode Safes chains', () => {
    const store = setup()

    expect(buildEgressPolicy(store.getState()).allowedOrigins).toEqual([RPC_ORIGIN])

    store.dispatch(setRpc({ chainId: '1', rpc: 'not a url' }))
    expect(buildEgressPolicy(store.getState()).allowedOrigins).toEqual([])
  })

  it('blocks CGW propose, preview, estimation and security paths for links-mode Safes', () => {
    const { blockedPathPatterns } = buildEgressPolicy(setup().getState())
    const matches = (url: string) => blockedPathPatterns.some((pattern) => pattern.test(url))
    const lower = SAFE.toLowerCase()

    expect(matches(`${GATEWAY_URL}/v1/chains/1/transactions/${lower}/propose`)).toBe(true)
    expect(matches(`${GATEWAY_URL}/v1/chains/1/transactions/${SAFE}/preview`)).toBe(true)
    expect(matches(`${GATEWAY_URL}/v2/chains/1/safes/${lower}/multisig-transactions/estimations`)).toBe(true)
    expect(matches(`${GATEWAY_URL}/v1/chains/1/security/${SAFE}/counterparty-analysis`)).toBe(true)
    expect(matches(`${GATEWAY_URL}/v1/chains/1/security/${lower}/threat-analysis`)).toBe(true)
    expect(matches(`${GATEWAY_URL}/v1/chains/1/transactions/${OTHER_SAFE}/propose`)).toBe(false)
    expect(matches(`${GATEWAY_URL}/v1/chains/1/safes/${SAFE}`)).toBe(false)
    expect(matches(`${GATEWAY_URL}/v1/chains/1/safes/${SAFE}/nonces`)).toBe(false)
  })

  const matcher = (patterns: RegExp[]) => (url: string) => patterns.some((pattern) => pattern.test(url))

  const loadChainConfigs = async (store: ReturnType<typeof makeStore>, chains: Array<[string, boolean]>) => {
    const results = chains.map(([chainId, isEnabled]) =>
      chainBuilder()
        .with({ chainId, features: isEnabled ? [FEATURES.PRIVATE_QUEUE] : [] })
        .build(),
    )
    server.use(http.get(`${GATEWAY_URL}/v1/chains`, () => HttpResponse.json({ results, next: null })))
    await store.dispatch(
      apiSliceWithChainsConfig.endpoints.getChainsConfig.initiate(undefined, { forceRefetch: true, subscribe: false }),
    )
  }

  it('scopes the blocked paths to the chain of the links-mode Safe', () => {
    const matches = matcher(buildEgressPolicy(setup().getState()).blockedPathPatterns)

    expect(matches(`${GATEWAY_URL}/v1/chains/1/transactions/${SAFE}/propose`)).toBe(true)
    expect(matches(`${GATEWAY_URL}/v1/chains/5/transactions/${SAFE}/propose`)).toBe(false)
    expect(matches(`${GATEWAY_URL}/v1/chains/10/transactions/${SAFE}/preview`)).toBe(false)
    expect(matches(`${GATEWAY_URL}/v2/chains/10/safes/${SAFE}/multisig-transactions/estimations`)).toBe(false)
    expect(matches(`${GATEWAY_URL}/v1/chains/10/security/${SAFE}/threat-analysis`)).toBe(false)
    expect(matches(`${GATEWAY_URL}/v1/chains/11/transactions/${SAFE}/propose`)).toBe(false)
    expect(matches(`${GATEWAY_URL}/v1/chains/1/security/${SAFE}/recipient/${OTHER_SAFE}`)).toBe(true)
  })

  it('blocks paths only on chains whose private queue flag is on once chain configs are loaded', async () => {
    const store = setup()
    await loadChainConfigs(store, [['1', false]])
    const flagOff = matcher(buildEgressPolicy(store.getState()).blockedPathPatterns)

    expect(flagOff(`${GATEWAY_URL}/v1/chains/1/transactions/${SAFE}/propose`)).toBe(false)
    expect(buildEgressPolicy(store.getState()).secrets).toContain(SECRET)

    await loadChainConfigs(store, [['1', true]])
    const flagOn = matcher(buildEgressPolicy(store.getState()).blockedPathPatterns)

    expect(flagOn(`${GATEWAY_URL}/v1/chains/1/transactions/${SAFE}/propose`)).toBe(true)
  })

  it('blocks paths while only the build-time chain configs are loaded', () => {
    const matches = matcher(buildEgressPolicy(setup().getState()).blockedPathPatterns)

    expect(matches(`${GATEWAY_URL}/v1/chains/1/transactions/${SAFE}/propose`)).toBe(true)
  })

  it('is empty when no Safe is in links mode and no token was captured', () => {
    expect(buildEgressPolicy(makeStore(undefined, { skipBroadcast: true }).getState())).toEqual({
      secrets: [],
      allowedOrigins: [],
      blockedPathPatterns: [],
      publicProposals: [],
    })
  })
})

describe('co-signing public queued transactions of a links-mode Safe', () => {
  const PUBLIC_HASH = `0x${'a1'.repeat(32)}`
  const PRIVATE_HASH = `0x${'b2'.repeat(32)}`
  const UNKNOWN_HASH = `0x${'c3'.repeat(32)}`
  const PROPOSE_URL = `${GATEWAY_URL}/v1/chains/1/transactions/${SAFE}/propose`

  let uninstall: (() => void) | undefined

  const queuedItem = (safeTxHash: string): TransactionQueuedItem => ({
    type: 'TRANSACTION',
    conflictType: 'None',
    transaction: safeTxSummaryBuilder()
      .with({ id: `multisig_${SAFE}_${safeTxHash}` })
      .build(),
  })

  const setup = () => {
    const store = makeStore(undefined, { skipBroadcast: true })
    store.dispatch(setPrivateQueueMode({ chainId: '1', safeAddress: SAFE, mode: 'links' }))
    store.dispatch(
      safeInfoSlice.actions.set({
        data: extendedSafeInfoBuilder()
          .with({ chainId: '1', address: { value: SAFE } })
          .build(),
        loading: false,
        loaded: true,
      }),
    )
    store.dispatch(
      txQueueSlice.actions.set({
        data: { results: [queuedItem(PUBLIC_HASH), queuedItem(PRIVATE_HASH)] },
        loading: false,
        loaded: true,
      }),
    )
    store.dispatch(
      upsertPrivateTx({
        chainId: '1',
        safeAddress: SAFE,
        safeVersion: '1.4.1',
        safeTxHash: PRIVATE_HASH,
        tx: {
          to: OTHER_SAFE,
          value: '0',
          data: '0x',
          operation: 0,
          safeTxGas: '0',
          baseGas: '0',
          gasPrice: '0',
          gasToken: '0x0000000000000000000000000000000000000000',
          refundReceiver: '0x0000000000000000000000000000000000000000',
          nonce: 1,
        },
        signatures: {},
        createdAt: 1,
      }),
    )
    uninstall = installEgressGuard(() => buildEgressPolicy(store.getState()))
  }

  const propose = (safeTxHash: string) =>
    fetch(new Request(PROPOSE_URL, { method: 'POST', body: JSON.stringify({ safeTxHash, signature: '0x01' }) }))

  beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => undefined))

  afterEach(() => {
    uninstall?.()
    uninstall = undefined
    jest.restoreAllMocks()
  })

  it('lets a signature of a public queued transaction through to propose', async () => {
    const spy = spyHandler('post', PROPOSE_URL)
    setup()

    await expect(propose(PUBLIC_HASH.toUpperCase().replace('0X', '0x'))).resolves.toBeInstanceOf(Response)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a private record', PRIVATE_HASH],
    ['an unknown transaction', UNKNOWN_HASH],
  ])('blocks a propose of %s', async (_, safeTxHash) => {
    const spy = spyHandler('post', PROPOSE_URL)
    setup()

    await expect(propose(safeTxHash)).rejects.toBeInstanceOf(PrivateQueueEgressError)
    expect(spy).not.toHaveBeenCalled()
  })

  it('keeps preview blocked for a public queued transaction', async () => {
    setup()

    await expect(
      fetch(`${GATEWAY_URL}/v1/chains/1/transactions/${SAFE}/preview`, {
        method: 'POST',
        body: JSON.stringify({ safeTxHash: PUBLIC_HASH }),
      }),
    ).rejects.toBeInstanceOf(PrivateQueueEgressError)
  })
})

describe('private transactions already executed on-chain', () => {
  const EXECUTED_HASH = `0x${'d4'.repeat(32)}`
  const PENDING_HASH = `0x${'e5'.repeat(32)}`
  const EXECUTED_DATA = `0x${'f6'.repeat(36)}`
  const PENDING_DATA = `0x${'a7'.repeat(36)}`
  const detailsUrl = (safeTxHash: string) => `${GATEWAY_URL}/v1/chains/1/transactions/multisig_${SAFE}_${safeTxHash}`

  let uninstall: (() => void) | undefined

  const historyItem = (safeTxHash: string, safeAddress = SAFE): TransactionItem => ({
    type: 'TRANSACTION',
    conflictType: 'None',
    transaction: safeTxSummaryBuilder()
      .with({ id: `multisig_${safeAddress}_${safeTxHash}` })
      .build(),
  })

  const privateRecord = (safeTxHash: string, data: string, nonce: number): PrivateTxRecord => ({
    chainId: '1',
    safeAddress: SAFE,
    safeVersion: '1.4.1',
    safeTxHash,
    tx: {
      to: OTHER_SAFE,
      value: '0',
      data,
      operation: 0,
      safeTxGas: '0',
      baseGas: '0',
      gasPrice: '0',
      gasToken: '0x0000000000000000000000000000000000000000',
      refundReceiver: '0x0000000000000000000000000000000000000000',
      nonce,
    },
    signatures: {},
    createdAt: 1,
  })

  const setup = (historySafe = SAFE) => {
    const store = makeStore(undefined, { skipBroadcast: true })
    store.dispatch(setPrivateQueueMode({ chainId: '1', safeAddress: SAFE, mode: 'links' }))
    store.dispatch(
      txHistorySlice.actions.set({
        data: { results: [{ type: 'DATE_LABEL', timestamp: 1 }, historyItem(EXECUTED_HASH, historySafe)] },
        loading: false,
        loaded: true,
      }),
    )
    store.dispatch(upsertPrivateTx(privateRecord(EXECUTED_HASH, EXECUTED_DATA, 1)))
    store.dispatch(upsertPrivateTx(privateRecord(PENDING_HASH, PENDING_DATA, 2)))
    return store
  }

  beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => undefined))

  afterEach(() => {
    uninstall?.()
    uninstall = undefined
    jest.restoreAllMocks()
  })

  it('drops the secrets of a private transaction found in the transaction history', () => {
    const { secrets } = buildEgressPolicy(setup().getState())

    expect(secrets).not.toContain('d4'.repeat(32))
    expect(secrets).not.toContain('f6'.repeat(36))
    expect(secrets).toEqual(expect.arrayContaining(['e5'.repeat(32), 'a7'.repeat(36)]))
  })

  it('ignores a history item of another Safe', () => {
    const { secrets } = buildEgressPolicy(setup(OTHER_SAFE).getState())

    expect(secrets).toEqual(expect.arrayContaining(['d4'.repeat(32), 'f6'.repeat(36)]))
  })

  it('lets the details of an executed private transaction load and keeps pending ones blocked', async () => {
    const spy = spyHandler('get', `${GATEWAY_URL}/v1/chains/1/transactions/:id`)
    const store = setup()
    uninstall = installEgressGuard(() => buildEgressPolicy(store.getState()))

    await expect(fetch(detailsUrl(EXECUTED_HASH))).resolves.toBeInstanceOf(Response)
    await expect(fetch(detailsUrl(PENDING_HASH))).rejects.toBeInstanceOf(PrivateQueueEgressError)
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
