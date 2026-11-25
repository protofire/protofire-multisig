import { faker } from '@faker-js/faker'
import type { RootState } from '@/store'
import {
  assignPrivateTxLocalIds,
  mergePrivateTxSignatures,
  privateQueueSlice,
  removePrivateTx,
  selectLinksModeSafeKeys,
  selectMaxPendingPrivateNonce,
  selectPrivateQueueMode,
  selectPrivateTx,
  selectPrivateTxByLocalId,
  selectPrivateTxs,
  setPrivateQueueMode,
  setPrivateTxExecuted,
  clearPrivateTxExecution,
  upsertPrivateTx,
} from '../privateQueueSlice'
import type { PrivateTxRecord } from '../../types'
import { privateSafeKey } from '../../utils/safeKey'

const chainId = '1'
const safeAddress = faker.finance.ethereumAddress()

const makeRecord = (overrides: Partial<PrivateTxRecord> = {}): PrivateTxRecord => ({
  chainId,
  safeAddress,
  safeVersion: '1.3.0',
  safeTxHash: faker.string.hexadecimal({ length: 64, casing: 'lower' }),
  tx: {
    to: faker.finance.ethereumAddress(),
    value: '0',
    data: '0x',
    operation: 0,
    safeTxGas: '0',
    baseGas: '0',
    gasPrice: '0',
    gasToken: '0x0000000000000000000000000000000000000000',
    refundReceiver: '0x0000000000000000000000000000000000000000',
    nonce: 0,
  },
  signatures: {},
  createdAt: 1,
  ...overrides,
})

type SliceState = ReturnType<typeof privateQueueSlice.reducer>
type SliceAction = Parameters<typeof privateQueueSlice.reducer>[1]

const reduce = (...actions: SliceAction[]): SliceState =>
  actions.reduce(
    (state, action) => privateQueueSlice.reducer(state, action),
    privateQueueSlice.reducer(undefined, { type: 'init' }),
  )

const toRoot = (state: SliceState) => ({ [privateQueueSlice.name]: state }) as unknown as RootState

describe('privateQueueSlice', () => {
  it('defaults the mode to off and keys the mode case-insensitively by address', () => {
    expect(selectPrivateQueueMode(toRoot(reduce()), chainId, safeAddress)).toBe('off')

    const state = toRoot(
      reduce(setPrivateQueueMode({ chainId, safeAddress: safeAddress.toLowerCase(), mode: 'links' })),
    )
    expect(selectPrivateQueueMode(state, chainId, safeAddress.toUpperCase().replace('0X', '0x'))).toBe('links')
    expect(selectLinksModeSafeKeys(state)).toHaveLength(1)
  })

  it('merges signatures and keeps the first createdAt on repeated upsert', () => {
    const base = makeRecord()
    const state = toRoot(
      reduce(
        upsertPrivateTx({ ...base, signatures: { '0xa': '0x01' }, createdAt: 10 }),
        upsertPrivateTx({ ...base, signatures: { '0xb': '0x02' }, createdAt: 20 }),
      ),
    )

    const records = selectPrivateTxs(state, chainId, safeAddress)
    expect(records).toHaveLength(1)
    expect(records[0].signatures).toEqual({ '0xa': '0x01', '0xb': '0x02' })
    expect(records[0].createdAt).toBe(10)
  })

  it('sorts by nonce then createdAt', () => {
    const tx = makeRecord().tx
    const r5 = makeRecord({ tx: { ...tx, nonce: 5 }, createdAt: 1 })
    const r3 = makeRecord({ tx: { ...tx, nonce: 3 }, createdAt: 1 })
    const r3Later = makeRecord({ tx: { ...tx, nonce: 3 }, createdAt: 2 })
    const state = toRoot(reduce(upsertPrivateTx(r5), upsertPrivateTx(r3Later), upsertPrivateTx(r3)))

    expect(selectPrivateTxs(state, chainId, safeAddress).map((r) => r.safeTxHash)).toEqual([
      r3.safeTxHash,
      r3Later.safeTxHash,
      r5.safeTxHash,
    ])
  })

  it('merges signatures, marks executed and removes', () => {
    const rec = makeRecord()
    const key = { chainId, safeAddress, safeTxHash: rec.safeTxHash }

    const merged = toRoot(
      reduce(upsertPrivateTx(rec), mergePrivateTxSignatures({ ...key, signatures: { '0xc': '0x03' } })),
    )
    expect(selectPrivateTx(merged, chainId, safeAddress, rec.safeTxHash)?.signatures).toEqual({ '0xc': '0x03' })

    const executed = toRoot(reduce(upsertPrivateTx(rec), setPrivateTxExecuted({ ...key, executionTxHash: '0xdead' })))
    expect(selectPrivateTx(executed, chainId, safeAddress, rec.safeTxHash)?.executionTxHash).toBe('0xdead')

    const removed = toRoot(reduce(upsertPrivateTx(rec), removePrivateTx(key)))
    expect(selectPrivateTxs(removed, chainId, safeAddress)).toEqual([])
  })

  it('clears a failed execution so the record counts as pending again', () => {
    const rec = makeRecord({ tx: { ...makeRecord().tx, nonce: 6 } })
    const key = { chainId, safeAddress, safeTxHash: rec.safeTxHash }

    const cleared = toRoot(
      reduce(
        upsertPrivateTx(rec),
        setPrivateTxExecuted({ ...key, executionTxHash: '0xdead' }),
        clearPrivateTxExecution(key),
      ),
    )

    expect(selectPrivateTx(cleared, chainId, safeAddress, rec.safeTxHash)?.executionTxHash).toBeUndefined()
    expect(selectMaxPendingPrivateNonce(cleared, chainId, safeAddress)).toBe(6)
  })

  it('clears every record of the Safe executed in the same transaction', () => {
    const tx = makeRecord().tx
    const [first, second, other] = [3, 4, 5].map((nonce) => makeRecord({ tx: { ...tx, nonce } }))
    const otherSafe = makeRecord({ safeAddress: faker.finance.ethereumAddress() })
    const refOf = (record: PrivateTxRecord) => ({
      chainId: record.chainId,
      safeAddress: record.safeAddress,
      safeTxHash: record.safeTxHash,
    })

    const state = toRoot(
      reduce(
        ...[first, second, other, otherSafe].map((record) => upsertPrivateTx(record)),
        setPrivateTxExecuted({ ...refOf(first), executionTxHash: '0xbatch' }),
        setPrivateTxExecuted({ ...refOf(second), executionTxHash: '0xbatch' }),
        setPrivateTxExecuted({ ...refOf(other), executionTxHash: '0xother' }),
        setPrivateTxExecuted({ ...refOf(otherSafe), executionTxHash: '0xbatch' }),
        clearPrivateTxExecution(refOf(second)),
      ),
    )

    const hashOf = (record: PrivateTxRecord) =>
      selectPrivateTx(state, record.chainId, record.safeAddress, record.safeTxHash)?.executionTxHash
    expect(hashOf(first)).toBeUndefined()
    expect(hashOf(second)).toBeUndefined()
    expect(hashOf(other)).toBe('0xother')
    expect(hashOf(otherSafe)).toBe('0xbatch')
  })

  it('ignores executed records for the max pending nonce', () => {
    const tx = makeRecord().tx
    const pending = makeRecord({ tx: { ...tx, nonce: 4 } })
    const executed = makeRecord({ tx: { ...tx, nonce: 9 }, executionTxHash: '0xbeef' })
    const state = toRoot(reduce(upsertPrivateTx(pending), upsertPrivateTx(executed)))

    expect(selectMaxPendingPrivateNonce(state, chainId, safeAddress)).toBe(4)
    expect(selectMaxPendingPrivateNonce(toRoot(reduce()), chainId, safeAddress)).toBeUndefined()
  })

  describe('local ids', () => {
    const LOCAL_ID_RE = /^[0-9a-f]{32}$/

    it('gives every new record an opaque local id that is not derived from the hash', () => {
      const rec = makeRecord()
      const state = toRoot(reduce(upsertPrivateTx(rec)))
      const stored = selectPrivateTx(state, chainId, safeAddress, rec.safeTxHash)

      expect(stored?.localId).toMatch(LOCAL_ID_RE)
      expect(rec.safeTxHash).not.toContain(stored?.localId)
    })

    it('keeps the first local id when the record is upserted again', () => {
      const rec = makeRecord()
      const first = upsertPrivateTx(rec)
      const second = upsertPrivateTx({ ...rec, signatures: { '0xb': '0x02' } })
      const state = toRoot(reduce(first, second))

      expect(first.payload.localId).not.toBe(second.payload.localId)
      expect(selectPrivateTx(state, chainId, safeAddress, rec.safeTxHash)?.localId).toBe(first.payload.localId)
    })

    it('assigns local ids only to stored records that lack one', () => {
      const legacy = makeRecord()
      const withId = makeRecord({ localId: 'f'.repeat(32) })
      const key = privateSafeKey(chainId, safeAddress)
      const initial = {
        modes: {},
        txs: { [key]: { [legacy.safeTxHash]: legacy, [withId.safeTxHash]: withId } },
      }
      const action = assignPrivateTxLocalIds([
        { chainId, safeAddress, safeTxHash: legacy.safeTxHash },
        { chainId, safeAddress, safeTxHash: withId.safeTxHash },
      ])
      const state = toRoot(privateQueueSlice.reducer(initial, action))

      expect(selectPrivateTx(state, chainId, safeAddress, legacy.safeTxHash)?.localId).toMatch(LOCAL_ID_RE)
      expect(selectPrivateTx(state, chainId, safeAddress, withId.safeTxHash)?.localId).toBe('f'.repeat(32))
    })

    it('finds a record by its local id only', () => {
      const rec = makeRecord()
      const state = toRoot(reduce(upsertPrivateTx(rec)))
      const { localId } = selectPrivateTx(state, chainId, safeAddress, rec.safeTxHash) ?? {}

      expect(selectPrivateTxByLocalId(state, chainId, safeAddress, localId ?? '')?.safeTxHash).toBe(rec.safeTxHash)
      expect(selectPrivateTxByLocalId(state, chainId, safeAddress, rec.safeTxHash)).toBeUndefined()
      expect(selectPrivateTxByLocalId(state, chainId, safeAddress, '')).toBeUndefined()
    })
  })
})
