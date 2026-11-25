import type { PayloadAction } from '@reduxjs/toolkit'
import { createSelector, createSlice } from '@reduxjs/toolkit'
import type { RootState } from '@/store'
import type { PrivateQueueMode, PrivateTxRecord } from '../types'
import { privateSafeKey } from '../utils/safeKey'
import { createPrivateTxLocalId } from '../utils/localId'

export type PrivateQueueState = {
  modes: Record<string, PrivateQueueMode>
  txs: Record<string, Record<string, PrivateTxRecord>>
}

type TxRef = { chainId: string; safeAddress: string; safeTxHash: string }

const initialState: PrivateQueueState = { modes: {}, txs: {} }

const findTx = (state: PrivateQueueState, { chainId, safeAddress, safeTxHash }: TxRef) =>
  state.txs[privateSafeKey(chainId, safeAddress)]?.[safeTxHash.toLowerCase()]

export const privateQueueSlice = createSlice({
  name: 'privateQueue',
  initialState,
  reducers: {
    setPrivateQueueMode: (
      state,
      { payload }: PayloadAction<{ chainId: string; safeAddress: string; mode: PrivateQueueMode }>,
    ) => {
      state.modes[privateSafeKey(payload.chainId, payload.safeAddress)] = payload.mode
    },
    upsertPrivateTx: {
      reducer: (state, { payload }: PayloadAction<PrivateTxRecord & { localId: string }>) => {
        const key = privateSafeKey(payload.chainId, payload.safeAddress)
        const hash = payload.safeTxHash.toLowerCase()
        const bucket = (state.txs[key] ??= {})
        const existing = bucket[hash]

        bucket[hash] = existing
          ? {
              ...existing,
              localId: existing.localId ?? payload.localId,
              signatures: { ...existing.signatures, ...payload.signatures },
            }
          : { ...payload, safeTxHash: hash }
      },
      prepare: (record: PrivateTxRecord) => ({
        payload: { ...record, localId: record.localId ?? createPrivateTxLocalId() },
      }),
    },
    assignPrivateTxLocalIds: {
      reducer: (state, { payload }: PayloadAction<Array<TxRef & { localId: string }>>) => {
        payload.forEach((ref) => {
          const record = findTx(state, ref)
          if (record && !record.localId) record.localId = ref.localId
        })
      },
      prepare: (refs: TxRef[]) => ({
        payload: refs.map((ref) => ({ ...ref, localId: createPrivateTxLocalId() })),
      }),
    },
    mergePrivateTxSignatures: (state, { payload }: PayloadAction<TxRef & { signatures: Record<string, string> }>) => {
      const record = findTx(state, payload)
      if (record) record.signatures = { ...record.signatures, ...payload.signatures }
    },
    setPrivateTxExecuted: (state, { payload }: PayloadAction<TxRef & { executionTxHash: string }>) => {
      const record = findTx(state, payload)
      if (record) record.executionTxHash = payload.executionTxHash
    },
    /** Also clears the other records of the Safe sent in the same (batch) execution. */
    clearPrivateTxExecution: (state, { payload }: PayloadAction<TxRef>) => {
      const executionTxHash = findTx(state, payload)?.executionTxHash
      if (!executionTxHash) return

      Object.values(state.txs[privateSafeKey(payload.chainId, payload.safeAddress)] ?? {})
        .filter((record) => record.executionTxHash === executionTxHash)
        .forEach((record) => delete record.executionTxHash)
    },
    removePrivateTx: (state, { payload }: PayloadAction<TxRef>) => {
      const bucket = state.txs[privateSafeKey(payload.chainId, payload.safeAddress)]
      if (bucket) delete bucket[payload.safeTxHash.toLowerCase()]
    },
  },
})

export const {
  setPrivateQueueMode,
  upsertPrivateTx,
  assignPrivateTxLocalIds,
  mergePrivateTxSignatures,
  setPrivateTxExecuted,
  clearPrivateTxExecution,
  removePrivateTx,
} = privateQueueSlice.actions

const selectState = (state: RootState): PrivateQueueState => state[privateQueueSlice.name]

export const selectPrivateQueueMode = (state: RootState, chainId: string, safeAddress: string): PrivateQueueMode =>
  selectState(state).modes[privateSafeKey(chainId, safeAddress)] ?? 'off'

const byNonceThenCreated = (a: PrivateTxRecord, b: PrivateTxRecord) =>
  a.tx.nonce - b.tx.nonce || a.createdAt - b.createdAt

export const selectPrivateTxs = createSelector(
  [
    (state: RootState) => selectState(state).txs,
    (_: RootState, chainId: string, safeAddress: string) => privateSafeKey(chainId, safeAddress),
  ],
  (txs, key): PrivateTxRecord[] => Object.values(txs[key] ?? {}).sort(byNonceThenCreated),
)

export const selectPrivateTx = (
  state: RootState,
  chainId: string,
  safeAddress: string,
  safeTxHash: string,
): PrivateTxRecord | undefined =>
  selectState(state).txs[privateSafeKey(chainId, safeAddress)]?.[safeTxHash.toLowerCase()]

export const selectPrivateTxByLocalId = (
  state: RootState,
  chainId: string,
  safeAddress: string,
  localId: string,
): PrivateTxRecord | undefined =>
  localId
    ? Object.values(selectState(state).txs[privateSafeKey(chainId, safeAddress)] ?? {}).find(
        (record) => record.localId === localId,
      )
    : undefined

export const selectLinksModeSafeKeys = createSelector([(state: RootState) => selectState(state).modes], (modes) =>
  Object.keys(modes).filter((key) => modes[key] === 'links'),
)

export const selectMaxPendingPrivateNonce = (
  state: RootState,
  chainId: string,
  safeAddress: string,
): number | undefined => {
  const nonces = selectPrivateTxs(state, chainId, safeAddress)
    .filter((record) => !record.executionTxHash)
    .map((record) => record.tx.nonce)
  return nonces.length ? Math.max(...nonces) : undefined
}
