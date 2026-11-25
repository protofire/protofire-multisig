import { Wallet } from 'ethers'
import { checksumAddress } from '@safe-global/utils/utils/addresses'
import { buildPrivateTxData, buildSignedPayload, payloadToRecord } from '../../testing/signedPayload'
import { privateSafeKey } from '../../utils/safeKey'
import type { PrivateTxRecord } from '../../types'
import { sanitizePrivateQueueState } from '../sanitizePrivateQueueState'

const OWNER = new Wallet('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
const SAFE = checksumAddress('0xa77de01e157f9f57c7c4a326eee9c4874d0598b6')
const OTHER_SAFE = checksumAddress('0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed')
const KEY = privateSafeKey('1', SAFE)
const OTHER_KEY = privateSafeKey('1', OTHER_SAFE)

const makeRecord = (nonce: number, safe = SAFE): PrivateTxRecord =>
  payloadToRecord(
    buildSignedPayload({
      chainId: '1',
      safe,
      safeVersion: '1.4.1',
      tx: buildPrivateTxData({ nonce }),
      signers: [OWNER],
    }),
    1_700_000_000_000 + nonce,
  )

const bucketOf = (...records: PrivateTxRecord[]) =>
  Object.fromEntries(records.map((record) => [record.safeTxHash, record]))

describe('sanitizePrivateQueueState', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it.each([[undefined], [null], ['state'], [42], [[]]])('returns the initial state for %p', (value) => {
    expect(sanitizePrivateQueueState(value)).toEqual({ modes: {}, txs: {} })
  })

  it('returns a valid state unchanged and does not warn', () => {
    const executed = { ...makeRecord(1), executionTxHash: `0x${'ef'.repeat(32)}`, localId: 'a'.repeat(32) }
    const state = {
      modes: { [KEY]: 'links', [OTHER_KEY]: 'off' },
      txs: { [KEY]: bucketOf(makeRecord(0), executed), [OTHER_KEY]: {} },
    }

    expect(sanitizePrivateQueueState(structuredClone(state))).toEqual(state)
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('replaces null modes and keeps valid transactions', () => {
    const txs = { [KEY]: bucketOf(makeRecord(0)) }

    expect(sanitizePrivateQueueState({ modes: null, txs })).toEqual({ modes: {}, txs })
    expect(console.warn).toHaveBeenCalledTimes(1)
  })

  it('replaces non-object transactions', () => {
    expect(sanitizePrivateQueueState({ modes: { [KEY]: 'links' }, txs: 'x' })).toEqual({
      modes: { [KEY]: 'links' },
      txs: {},
    })
  })

  it('drops unknown modes and invalid safe keys, keeping the valid ones', () => {
    const modes = {
      [KEY]: 'links',
      [OTHER_KEY]: 'foo',
      [`1:${SAFE.toLowerCase()}`]: 'links',
      [`0x1:${SAFE}`]: 'links',
      [SAFE]: 'links',
      'not-a-key': 'links',
    }

    expect(sanitizePrivateQueueState({ modes, txs: {} }).modes).toEqual({ [KEY]: 'links' })
  })

  it('drops invalid records and buckets, keeping the valid neighbours', () => {
    const valid = makeRecord(0)
    const nullSignatures = { ...makeRecord(1), signatures: null }
    const hugeValue = { ...makeRecord(2), tx: { ...makeRecord(2).tx, value: '9'.repeat(78) } }
    const wrongHashKey = makeRecord(3)
    const wrongSafe = makeRecord(4, OTHER_SAFE)
    const upperHash = makeRecord(5)
    const badSignature = { ...makeRecord(6), signatures: { [OWNER.address]: '0x1234' } }
    const badCreatedAt = { ...makeRecord(7), createdAt: Number.NaN }
    const badExecutionHash = { ...makeRecord(8), executionTxHash: '0x12' }
    const badLocalId = { ...makeRecord(9), localId: 5 }
    const badVersion = { ...makeRecord(10), safeVersion: 'latest' }

    const bucket = {
      ...bucketOf(valid),
      [nullSignatures.safeTxHash]: nullSignatures,
      [hugeValue.safeTxHash]: hugeValue,
      [`0x${'00'.repeat(32)}`]: wrongHashKey,
      [wrongSafe.safeTxHash]: wrongSafe,
      [upperHash.safeTxHash.toUpperCase().replace('0X', '0x')]: {
        ...upperHash,
        safeTxHash: upperHash.safeTxHash.toUpperCase().replace('0X', '0x'),
      },
      [badSignature.safeTxHash]: badSignature,
      [badCreatedAt.safeTxHash]: badCreatedAt,
      [badExecutionHash.safeTxHash]: badExecutionHash,
      [badLocalId.safeTxHash]: badLocalId,
      [badVersion.safeTxHash]: badVersion,
      junk: null,
    }

    const result = sanitizePrivateQueueState({
      modes: { [KEY]: 'links' },
      txs: { [KEY]: bucket, [OTHER_KEY]: null, 'not-a-key': bucketOf(valid) },
    })

    expect(result).toEqual({ modes: { [KEY]: 'links' }, txs: { [KEY]: bucketOf(valid) } })
    expect(console.warn).toHaveBeenCalledTimes(1)
  })

  it('does not log transaction data when dropping entries', () => {
    const record = { ...makeRecord(0), signatures: null }

    sanitizePrivateQueueState({ modes: { [KEY]: 'links' }, txs: { [KEY]: { [record.safeTxHash]: record } } })

    const logged = JSON.stringify(jest.mocked(console.warn).mock.calls)
    expect(logged).not.toContain(record.safeTxHash.slice(2))
    expect(logged.toLowerCase()).not.toContain(SAFE.slice(2).toLowerCase())
  })
})
