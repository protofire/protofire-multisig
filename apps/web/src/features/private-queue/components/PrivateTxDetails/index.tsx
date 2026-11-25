import { useCallback, useContext, useEffect, useMemo, useState, type ReactElement } from 'react'
import { EthSafeTransaction } from '@safe-global/protocol-kit'
import { useRouter } from 'next/router'
import {
  Box,
  Button,
  DialogActions,
  DialogContent,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Typography,
} from '@mui/material'
import ModalDialog from '@/components/common/ModalDialog'
import type { ExtendedSafeInfo } from '@safe-global/store/slices/SafeInfo/types'
import CheckWallet from '@/components/common/CheckWallet'
import { SafeTxContext } from '@/components/tx-flow/SafeTxProvider'
import EthHashInfo from '@/components/common/EthHashInfo'
import ErrorMessage from '@/components/tx/ErrorMessage'
import FieldsGrid from '@/components/tx/FieldsGrid'
import { SafeShieldProvider } from '@/features/safe-shield/SafeShieldContext'
import { AppRoutes } from '@/config/routes'
import { POLLING_INTERVAL } from '@/config/constants'
import useChainId from '@/hooks/useChainId'
import { useSafeAddressFromUrl } from '@/hooks/useSafeAddressFromUrl'
import { useAppDispatch, useAppSelector } from '@/store'
import { clearPendingTx } from '@/store/pendingTxsSlice'
import { toPrivateTxId } from '@/utils/privateTxId'
import {
  clearPrivateTxExecution,
  removePrivateTx,
  selectPrivateTxByLocalId,
  setPrivateTxExecuted,
  upsertPrivateTx,
} from '../../store'
import { usePrivateExecutionCheck } from '../../hooks/usePrivateExecutionCheck'
import { usePrivateQueueModeFor } from '../../hooks/usePrivateQueueMode'
import { useOnChainSafeState } from '../../hooks/useOnChainSafeState'
import { useHistorySafeTxHashes } from '../../hooks/useHistorySafeTxHashes'
import { usePrivateSignerGate } from '../../hooks/usePrivateSignerGate'
import { usePrivateTxAction } from '../../hooks/usePrivateTxAction'
import {
  evaluatePrivateTx,
  IMPORT_ERRORS,
  isLastMissingSigner,
  type PrivateTxEvaluation,
} from '../../services/evaluatePrivateTx'
import {
  buildSafeTxFromRecord,
  executePrivateTx,
  isRecordSignedBy,
  keepSignatures,
  recordFromSafeTx,
  signPrivateTx,
} from '../../services/privateTxActions'
import { STALE_EXECUTE_CAPTION } from '../../constants'
import type { PrivateTxRecord, PrivateTxStatus, SignatureCheck } from '../../types'
import PrivateTxSummary from '../PrivateTxSummary'
import ShareLinkDialog from '../ShareLinkDialog'
import ExecuteChecklist from '../ExecuteChecklist'
import PrivateRpcBanner from '../PrivateRpcBanner'
import PrivateSignerNotices from '../PrivateSignerNotices'
import PrivateTxStatusChip from '../PrivateTxStatusChip'

const NOT_STORED = 'This transaction is not stored in this browser.'
const VERSION_MISMATCH =
  'The Safe version on-chain differs from the version of this transaction, so its signatures are not valid.'
const EXECUTION_SUBMITTED =
  'Execution submitted. Waiting for it to be confirmed on-chain. If it never confirms, delete this transaction from this browser and import its link again.'
const EXECUTION_FAILED = 'Execution failed on-chain. You can try again.'
const EXECUTION_UNSEEN =
  'This execution has not appeared on-chain yet. If you are sure it was dropped, you can try again.'
const STALE_STATE_WARNING = 'Could not refresh this Safe from the network. The data shown may be out of date.'
const DELETE_CONFIRMATION =
  'Delete this transaction from this browser? Co-owners who received its link keep their copy.'
const SIGNABLE_STATUSES: PrivateTxStatus[] = ['awaiting-signatures', 'ready', 'future-nonce']

type SignatureLabelKey = 'valid' | Extract<SignatureCheck, { valid: false }>['reason']

const SIGNATURE_LABELS: Record<SignatureLabelKey, string> = {
  valid: 'Valid',
  'bad-signature': 'Invalid signature',
  'not-owner': 'Not an owner',
  'unsupported-type': 'Unsupported signature type',
}

const NONCE_LABELS: Record<PrivateTxEvaluation['verification']['nonceStatus'], string> = {
  current: 'Current',
  future: 'Future',
  outdated: 'Outdated',
}

const getSignatureLabel = (check: SignatureCheck): string => SIGNATURE_LABELS[check.valid ? 'valid' : check.reason]

const VerificationCard = ({
  record,
  evaluation,
  threshold,
}: {
  record: PrivateTxRecord
  evaluation: PrivateTxEvaluation
  threshold: number
}): ReactElement => (
  <Paper sx={{ p: 3 }}>
    <Stack gap={2}>
      <Stack direction="row" gap={2} alignItems="center">
        <Typography variant="h5" fontWeight={700}>
          Verification
        </Typography>
        <PrivateTxStatusChip status={evaluation.status} />
      </Stack>

      {evaluation.isVersionMismatch && <ErrorMessage>{VERSION_MISMATCH}</ErrorMessage>}

      <FieldsGrid title="Safe transaction hash">
        <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>
          {record.safeTxHash}
        </Typography>
      </FieldsGrid>
      <FieldsGrid title="Nonce">{`${record.tx.nonce} (${
        NONCE_LABELS[evaluation.verification.nonceStatus]
      })`}</FieldsGrid>
      <FieldsGrid title="Signatures">{`${evaluation.validSigners.length}/${threshold}`}</FieldsGrid>

      <Table size="small">
        <TableBody>
          {evaluation.verification.signatureChecks.map((check) => (
            <TableRow key={check.signer} data-testid="private-tx-signature">
              <TableCell>
                <EthHashInfo address={check.signer} showCopyButton hasExplorer />
              </TableCell>
              <TableCell>
                <Typography variant="body2" color={check.valid ? 'success.main' : 'error.main'}>
                  {getSignatureLabel(check)}
                </Typography>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Stack>
  </Paper>
)

const PrivateTxActions = ({
  record,
  evaluation,
  onChainState,
  isStale,
}: {
  record: PrivateTxRecord
  evaluation: PrivateTxEvaluation
  onChainState: ExtendedSafeInfo
  isStale: boolean
}): ReactElement => {
  const router = useRouter()
  const dispatch = useAppDispatch()
  const gate = usePrivateSignerGate(onChainState.owners)
  const { signer } = gate
  const { isSubmitting, submitError, runAction } = usePrivateTxAction()
  const [isShareOpen, setIsShareOpen] = useState(false)
  const [isChecklistReady, setIsChecklistReady] = useState(false)
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const safeTxContext = useContext(SafeTxContext)
  // Lets the shared risk confirmation word itself for a transaction
  const reviewContext = useMemo(
    () => ({ ...safeTxContext, safeTx: new EthSafeTransaction(record.tx) }),
    [safeTxContext, record.tx],
  )

  const isExecutionPending = !!record.executionTxHash && evaluation.status !== 'executed'
  const executionIssue = usePrivateExecutionCheck(isExecutionPending ? record.executionTxHash : undefined, onChainState)
  const [hasExecutionFailed, setHasExecutionFailed] = useState(false)

  const clearExecution = useCallback(
    () =>
      dispatch(
        clearPrivateTxExecution({
          chainId: record.chainId,
          safeAddress: record.safeAddress,
          safeTxHash: record.safeTxHash,
        }),
      ),
    [dispatch, record.chainId, record.safeAddress, record.safeTxHash],
  )

  // Only a mined, reverted execution is cleared automatically. An unseen one may still be pending in a private RPC.
  useEffect(() => {
    if (executionIssue !== 'failed') return
    setHasExecutionFailed(true)
    clearExecution()
  }, [executionIssue, clearExecution])
  // The owner whose signature is the only one missing approves the transaction by executing it
  const isSignAndExecute = gate.isOwner && isLastMissingSigner(evaluation, onChainState.threshold, signer?.address)
  const isExecutable = evaluation.status === 'ready' || isSignAndExecute
  // The checklist unmounts while the transaction is not executable: ask for it again when it is executable again
  useEffect(() => {
    if (!isExecutable) setIsChecklistReady(false)
  }, [isExecutable])
  const isSignedBySigner = !!signer && evaluation.validSigners.includes(signer.address.toLowerCase())
  const canSign =
    gate.canAct &&
    !isSubmitting &&
    !isSignedBySigner &&
    !evaluation.isVersionMismatch &&
    SIGNABLE_STATUSES.includes(evaluation.status)
  const canExecute =
    gate.canAct && !isSubmitting && isExecutable && isChecklistReady && !record.executionTxHash && !isStale

  const handleSign = () =>
    runAction(async () => {
      if (!signer?.provider) return

      const signed = await signPrivateTx({ safeTx: await buildSafeTxFromRecord(record), provider: signer.provider })
      const updated = recordFromSafeTx({
        safeTx: signed,
        chainId: record.chainId,
        safeAddress: record.safeAddress,
        safeVersion: record.safeVersion,
      })
      if (updated.safeTxHash !== record.safeTxHash || !isRecordSignedBy(updated, signer.address)) {
        throw new Error('Private transaction hash mismatch')
      }

      dispatch(upsertPrivateTx(updated))
      setIsShareOpen(true)
    })

  const handleExecute = () =>
    runAction(async () => {
      if (!signer?.provider) return
      setHasExecutionFailed(false)

      const executionTxHash = await executePrivateTx({
        record: keepSignatures(record, evaluation.validSigners),
        provider: signer.provider,
        signerAddress: signer.address,
      })
      dispatch(
        setPrivateTxExecuted({
          chainId: record.chainId,
          safeAddress: record.safeAddress,
          safeTxHash: record.safeTxHash,
          executionTxHash,
        }),
      )
    })

  const handleDelete = () => {
    dispatch(
      removePrivateTx({ chainId: record.chainId, safeAddress: record.safeAddress, safeTxHash: record.safeTxHash }),
    )
    // A pending execution keeps the calldata in the persisted pending transactions
    dispatch(clearPendingTx({ txId: toPrivateTxId(record.safeAddress, record.safeTxHash) }))
    router.push({ pathname: AppRoutes.transactions.queue, query: { safe: router.query.safe } })
  }

  return (
    <Paper sx={{ p: 3 }}>
      <Stack gap={2}>
        {submitError && <ErrorMessage>{submitError.message}</ErrorMessage>}
        {isExecutionPending &&
          (executionIssue === 'unseen' ? (
            <ErrorMessage level="warning">
              {EXECUTION_UNSEEN}{' '}
              <Button size="small" variant="text" onClick={clearExecution}>
                Try again
              </Button>
            </ErrorMessage>
          ) : (
            <ErrorMessage level="info">{EXECUTION_SUBMITTED}</ErrorMessage>
          ))}
        {!isExecutionPending && hasExecutionFailed && <ErrorMessage level="warning">{EXECUTION_FAILED}</ErrorMessage>}
        <SafeTxContext.Provider value={reviewContext}>
          <PrivateSignerNotices gate={gate} />
        </SafeTxContext.Provider>
        {isExecutable && <ExecuteChecklist chainId={record.chainId} onChange={setIsChecklistReady} />}

        {isStale && isExecutable && (
          <Typography variant="caption" color="text.secondary" textAlign="right">
            {STALE_EXECUTE_CAPTION}
          </Typography>
        )}

        <Stack direction="row" gap={2} flexWrap="wrap" justifyContent="flex-end">
          <Button variant="text" color="error" onClick={() => setIsDeleteOpen(true)}>
            Delete from this browser
          </Button>
          <Button variant="outlined" onClick={() => setIsShareOpen(true)}>
            Share link
          </Button>
          <CheckWallet checkNetwork allowProposer={false}>
            {(isOk) => (
              <Button variant="outlined" onClick={handleSign} disabled={!isOk || !canSign}>
                Sign
              </Button>
            )}
          </CheckWallet>
          <CheckWallet checkNetwork allowProposer={false}>
            {(isOk) => (
              <Button variant="contained" onClick={handleExecute} disabled={!isOk || !canExecute}>
                {isSignAndExecute ? 'Sign and execute' : 'Execute'}
              </Button>
            )}
          </CheckWallet>
        </Stack>
      </Stack>

      <ShareLinkDialog record={record} open={isShareOpen} onClose={() => setIsShareOpen(false)} />

      <ModalDialog
        open={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        dialogTitle="Delete from this browser"
        hideChainIndicator
      >
        <DialogContent data-dd-privacy="hidden">
          <Typography pt={1}>{DELETE_CONFIRMATION}</Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3 }}>
          <Button variant="outlined" onClick={() => setIsDeleteOpen(false)}>
            Cancel
          </Button>
          <Button variant="contained" color="error" onClick={handleDelete}>
            Delete
          </Button>
        </DialogActions>
      </ModalDialog>
    </Paper>
  )
}

const PrivateTxDetailsContent = (): ReactElement => {
  const router = useRouter()
  const id = typeof router.query.id === 'string' ? router.query.id : ''
  const chainId = useChainId()
  const safeAddress = useSafeAddressFromUrl()
  const record = useAppSelector((state) => selectPrivateTxByLocalId(state, chainId, safeAddress, id))
  const mode = usePrivateQueueModeFor(chainId, safeAddress)
  const [onChainState, onChainError] = useOnChainSafeState(chainId, safeAddress, POLLING_INTERVAL)
  const historyHashes = useHistorySafeTxHashes(safeAddress)

  const evaluation = useMemo(
    () => (record && onChainState ? evaluatePrivateTx(record, onChainState, historyHashes) : undefined),
    [record, onChainState, historyHashes],
  )

  if (!router.isReady) return <Skeleton variant="rounded" height={200} />
  if (!record) return <Typography>{NOT_STORED}</Typography>

  // The delegate call verdict depends on the Safe version, so the summary waits for the on-chain read
  const isVersionSettled = !!onChainState || !!onChainError

  return (
    <Stack gap={3}>
      {mode === 'links' && <PrivateRpcBanner chainId={chainId} />}

      <Paper sx={{ p: 3 }}>
        {isVersionSettled ? (
          <PrivateTxSummary tx={record.tx} chainId={record.chainId} safeVersion={onChainState?.version} />
        ) : (
          <Skeleton variant="rounded" height={120} />
        )}
      </Paper>

      {onChainError && (
        <ErrorMessage level={onChainState ? 'warning' : 'error'}>
          {onChainState ? STALE_STATE_WARNING : IMPORT_ERRORS.safeUnavailable}
        </ErrorMessage>
      )}

      {onChainState && evaluation ? (
        <>
          <VerificationCard record={record} evaluation={evaluation} threshold={onChainState.threshold} />
          <PrivateTxActions
            record={record}
            evaluation={evaluation}
            onChainState={onChainState}
            isStale={!!onChainError}
          />
        </>
      ) : (
        !onChainError && <Skeleton variant="rounded" height={200} />
      )}
    </Stack>
  )
}

const PrivateTxDetails = (): ReactElement => (
  <Box data-testid="private-tx-details" data-dd-privacy="hidden">
    <SafeShieldProvider isDisabled>
      <PrivateTxDetailsContent />
    </SafeShieldProvider>
  </Box>
)

export default PrivateTxDetails
