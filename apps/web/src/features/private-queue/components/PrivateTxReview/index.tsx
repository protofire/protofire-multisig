import { useCallback, useContext, useMemo, useState, type ReactElement } from 'react'
import { Box, Button, Skeleton, Stack, Typography } from '@mui/material'
import type { SubmitCallback } from '@/components/tx-flow/TxFlow'
import { SafeTxContext } from '@/components/tx-flow/SafeTxProvider'
import { TxModalContext } from '@/components/tx-flow'
import { TxFlowContext } from '@/components/tx-flow/TxFlowProvider'
import { TxFlowStep } from '@/components/tx-flow/TxFlowStep'
import TxCard, { TxCardActions } from '@/components/tx-flow/common/TxCard'
import CheckWallet from '@/components/common/CheckWallet'
import ErrorMessage from '@/components/tx/ErrorMessage'
import useSafeInfo from '@/hooks/useSafeInfo'
import { useAppDispatch } from '@/store'
import { addTx } from '@/store/batchSlice'
import type { SafeTransaction } from '@safe-global/types-kit'
import { setPrivateTxExecuted, upsertPrivateTx } from '../../store'
import {
  executePrivateTx,
  isRecordSignedBy,
  recordFromSafeTx,
  signPrivateTx,
  toPrivateTxData,
} from '../../services/privateTxActions'
import { toPrivateTxId } from '@/utils/privateTxId'
import type { PrivateTxRecord } from '../../types'
import PrivateTxSummary from '../PrivateTxSummary'
import ShareLinkDialog from '../ShareLinkDialog'
import ExecuteChecklist from '../ExecuteChecklist'
import PrivateSignerNotices from '../PrivateSignerNotices'
import { usePrivateSignerGate } from '../../hooks/usePrivateSignerGate'
import { usePrivateTxAction } from '../../hooks/usePrivateTxAction'
import { isPrivateQueueSupportedVersion } from '../../utils/version'
import { canAddToDraftBatch, safeTxToBatchCalls } from '../../services/draftBatch'

const ADD_TO_BATCH_ERROR = "Couldn't add this transaction to the batch."
const UNSUPPORTED_VERSION_ERROR =
  "The private queue can't sign for this Safe because its version is unknown or not supported."

type FlowAppData = { app?: { name?: string } } | undefined

const PrivateTxReview = ({ onSubmit }: { onSubmit: SubmitCallback }): ReactElement => {
  const { safeTx } = useContext(SafeTxContext)
  const { setTxFlow } = useContext(TxModalContext)
  const { isCreation, isBatch, isBatchable, data: flowData } = useContext(TxFlowContext)
  const { safe, safeAddress } = useSafeInfo()
  const gate = usePrivateSignerGate()
  const { signer } = gate
  const dispatch = useAppDispatch()

  const { isSubmitting, submitError, runAction } = usePrivateTxAction()
  const [sharedRecord, setSharedRecord] = useState<PrivateTxRecord>()
  const [isChecklistReady, setIsChecklistReady] = useState(false)

  const txData = useMemo(() => (safeTx ? toPrivateTxData(safeTx.data) : undefined), [safeTx])

  const buildRecord = useCallback(
    (tx: SafeTransaction): PrivateTxRecord | undefined =>
      safe.version
        ? recordFromSafeTx({ safeTx: tx, chainId: safe.chainId, safeAddress, safeVersion: safe.version })
        : undefined,
    [safe.version, safe.chainId, safeAddress],
  )

  const handleSign = () =>
    runAction(async () => {
      if (!safeTx || !signer?.provider) return

      const record = buildRecord(await signPrivateTx({ safeTx, provider: signer.provider }))
      if (!record || !isRecordSignedBy(record, signer.address)) {
        throw new Error('Private transaction hash mismatch')
      }

      dispatch(upsertPrivateTx(record))
      setSharedRecord(record)
      onSubmit({ txId: toPrivateTxId(safeAddress, record.safeTxHash) })
    })

  const handleExecute = () =>
    runAction(async () => {
      const record = safeTx && buildRecord(safeTx)
      if (!record || !signer?.provider) return

      const executionTxHash = await executePrivateTx({
        record,
        provider: signer.provider,
        signerAddress: signer.address,
      })

      dispatch(upsertPrivateTx(record))
      dispatch(
        setPrivateTxExecuted({ chainId: record.chainId, safeAddress, safeTxHash: record.safeTxHash, executionTxHash }),
      )
      onSubmit({ txId: toPrivateTxId(safeAddress, record.safeTxHash), isExecuted: true })
      setTxFlow(undefined)
    })

  const toBatchCalls = (tx: SafeTransaction) => {
    try {
      return safeTxToBatchCalls(tx.data)
    } catch {
      throw new Error(ADD_TO_BATCH_ERROR)
    }
  }

  const handleAddToBatch = () =>
    runAction(async () => {
      if (!safeTx) return

      toBatchCalls(safeTx).forEach((txData) => dispatch(addTx({ chainId: safe.chainId, safeAddress, txData })))
      onSubmit({ isExecuted: false })
      setTxFlow(undefined)
    })

  const handleDialogClose = () => setTxFlow(undefined)

  if (!safeTx || !txData) {
    return (
      <Box data-testid="private-tx-review" data-dd-privacy="hidden">
        <Skeleton variant="rounded" height={300} />
      </Box>
    )
  }

  const isVersionSupported = isPrivateQueueSupportedVersion(safe.version)
  const canSubmit = gate.canAct && isVersionSupported && !isSubmitting && !sharedRecord
  const canExecute = safe.threshold === 1 && txData.nonce === safe.nonce
  const appName = (flowData as FlowAppData)?.app?.name
  const showAddToBatch =
    isCreation && !isBatch && isBatchable && gate.canAct && isVersionSupported && canAddToDraftBatch(safeTx, appName)

  return (
    <TxFlowStep title="Review private transaction">
      <Box data-testid="private-tx-review" data-dd-privacy="hidden">
        <TxCard>
          <PrivateTxSummary tx={txData} chainId={safe.chainId} safeVersion={safe.version} />
        </TxCard>

        <TxCard>
          <Stack gap={2}>
            <Typography variant="body2">
              Signing keeps this transaction on this device and creates a link to share with the other signers.
            </Typography>

            {!isVersionSupported && <ErrorMessage>{UNSUPPORTED_VERSION_ERROR}</ErrorMessage>}
            {submitError && <ErrorMessage>{submitError.message}</ErrorMessage>}
            <PrivateSignerNotices gate={gate} />

            {canExecute && <ExecuteChecklist chainId={safe.chainId} onChange={setIsChecklistReady} />}
          </Stack>

          <TxCardActions>
            {showAddToBatch && (
              <CheckWallet checkNetwork allowProposer={false}>
                {(isOk) => (
                  <Button
                    variant="outlined"
                    onClick={handleAddToBatch}
                    disabled={!isOk || isSubmitting || !!sharedRecord}
                  >
                    Add to batch
                  </Button>
                )}
              </CheckWallet>
            )}
            {canExecute && (
              <CheckWallet checkNetwork allowProposer={false}>
                {(isOk) => (
                  <Button
                    variant="outlined"
                    onClick={handleExecute}
                    disabled={!isOk || !canSubmit || !isChecklistReady}
                  >
                    Execute
                  </Button>
                )}
              </CheckWallet>
            )}
            <CheckWallet checkNetwork allowProposer={false}>
              {(isOk) => (
                <Button variant="contained" onClick={handleSign} disabled={!isOk || !canSubmit}>
                  Sign and create link
                </Button>
              )}
            </CheckWallet>
          </TxCardActions>
        </TxCard>

        {sharedRecord && <ShareLinkDialog record={sharedRecord} open onClose={handleDialogClose} />}
      </Box>
    </TxFlowStep>
  )
}

export default PrivateTxReview
