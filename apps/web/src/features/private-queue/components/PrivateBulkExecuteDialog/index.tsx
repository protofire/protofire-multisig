import { useContext, useMemo, useState, type ReactElement } from 'react'
import { EthSafeTransaction } from '@safe-global/protocol-kit'
import {
  Button,
  DialogActions,
  DialogContent,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import type { ExtendedSafeInfo } from '@safe-global/store/slices/SafeInfo/types'
import ModalDialog from '@/components/common/ModalDialog'
import CheckWallet from '@/components/common/CheckWallet'
import ErrorMessage from '@/components/tx/ErrorMessage'
import { SafeTxContext } from '@/components/tx-flow/SafeTxProvider'
import { SafeShieldProvider } from '@/features/safe-shield/SafeShieldContext'
import { useAppDispatch } from '@/store'
import { setPrivateTxExecuted } from '../../store'
import { usePrivateSignerGate } from '../../hooks/usePrivateSignerGate'
import { usePrivateTxAction } from '../../hooks/usePrivateTxAction'
import { executePrivateTxBatch, matchFrozenRun } from '../../services/bulkExecution'
import { decodePrivateCalldata } from '../../services/decodeCalldata'
import { getMethodLabel } from '../../utils/methodLabel'
import { STALE_EXECUTE_CAPTION } from '../../constants'
import type { PrivateTxRecord } from '../../types'
import ExecuteChecklist from '../ExecuteChecklist'
import PrivateSignerNotices from '../PrivateSignerNotices'

const BULK_DESCRIPTION =
  'These transactions are executed together in one on-chain transaction. If one of them fails, none is executed.'
const RUN_CHANGED = 'These transactions changed. Close and open bulk execute again.'
const NO_WALLET_ERROR = 'Connect an owner wallet to execute.'
const NO_VERSION_ERROR = 'The Safe version could not be read from the network.'

type BulkExecuteProps = {
  records: PrivateTxRecord[]
  onChainState: ExtendedSafeInfo
  isStale: boolean
  onClose: () => void
}

type PrivateBulkExecuteDialogProps = BulkExecuteProps & { open: boolean }

const BulkRows = ({ records, threshold }: { records: PrivateTxRecord[]; threshold: number }): ReactElement => {
  const rows = useMemo(
    () =>
      records.map((record) => ({
        record,
        method: getMethodLabel(decodePrivateCalldata(record.tx)),
        signatureCount: Object.keys(record.signatures).length,
      })),
    [records],
  )

  return (
    <Table size="small">
      <TableHead>
        <TableRow>
          <TableCell>Nonce</TableCell>
          <TableCell>Action</TableCell>
          <TableCell>Signatures</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map(({ record, method, signatureCount }) => (
          <TableRow key={record.safeTxHash} data-testid="private-bulk-row">
            <TableCell>{record.tx.nonce}</TableCell>
            <TableCell>{method}</TableCell>
            <TableCell>{`${signatureCount}/${threshold}`}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

const BulkExecuteContent = ({
  records: liveRecords,
  onChainState,
  isStale,
  onClose,
}: BulkExecuteProps): ReactElement => {
  const dispatch = useAppDispatch()
  // The run shown when the dialog opened is the only one that can be executed from it
  const [frozenRecords] = useState(liveRecords)
  const [isExecuted, setIsExecuted] = useState(false)
  const records = useMemo(() => matchFrozenRun(frozenRecords, liveRecords), [frozenRecords, liveRecords])
  const hasRunChanged = !records && !isExecuted
  const gate = usePrivateSignerGate(onChainState.owners)
  const { signer } = gate
  const { isSubmitting, submitError, runAction } = usePrivateTxAction()
  const [isChecklistReady, setIsChecklistReady] = useState(false)
  const safeTxContext = useContext(SafeTxContext)
  const firstTx = frozenRecords[0]?.tx
  // Lets the shared risk confirmation word itself for a transaction
  const reviewContext = useMemo(
    () => ({ ...safeTxContext, safeTx: firstTx ? new EthSafeTransaction(firstTx) : undefined }),
    [safeTxContext, firstTx],
  )

  const canExecute = gate.canAct && isChecklistReady && !isStale && !isSubmitting && !!records

  const handleExecute = () =>
    runAction(async () => {
      if (!records) return
      if (!signer?.provider) throw new Error(NO_WALLET_ERROR)
      if (!onChainState.version) throw new Error(NO_VERSION_ERROR)

      const executionTxHash = await executePrivateTxBatch({
        records,
        provider: signer.provider,
        signerAddress: signer.address,
        chainId: onChainState.chainId,
        safeAddress: onChainState.address.value,
        safeVersion: onChainState.version,
        threshold: onChainState.threshold,
        implementationAddress: onChainState.implementation?.value,
      })
      setIsExecuted(true)
      records.forEach(({ chainId, safeAddress, safeTxHash }) =>
        dispatch(setPrivateTxExecuted({ chainId, safeAddress, safeTxHash, executionTxHash })),
      )
      onClose()
    })

  return (
    <>
      <DialogContent data-testid="private-bulk-execute" data-dd-privacy="hidden">
        <Stack gap={2} pt={1}>
          <Typography>{BULK_DESCRIPTION}</Typography>
          <BulkRows records={frozenRecords} threshold={onChainState.threshold} />

          {hasRunChanged && <ErrorMessage level="warning">{RUN_CHANGED}</ErrorMessage>}
          {submitError && <ErrorMessage>{submitError.message}</ErrorMessage>}
          <SafeTxContext.Provider value={reviewContext}>
            <PrivateSignerNotices gate={gate} />
          </SafeTxContext.Provider>
          <ExecuteChecklist chainId={onChainState.chainId} onChange={setIsChecklistReady} />

          {isStale && (
            <Typography variant="caption" color="text.secondary" textAlign="right">
              {STALE_EXECUTE_CAPTION}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 3 }}>
        <Button variant="outlined" onClick={onClose}>
          Cancel
        </Button>
        <CheckWallet checkNetwork allowProposer={false}>
          {(isOk) => (
            <Button variant="contained" onClick={handleExecute} disabled={!isOk || !canExecute}>
              Execute
            </Button>
          )}
        </CheckWallet>
      </DialogActions>
    </>
  )
}

const PrivateBulkExecuteDialog = ({ open, onClose, ...props }: PrivateBulkExecuteDialogProps): ReactElement => (
  <ModalDialog open={open} onClose={onClose} dialogTitle="Bulk execute" hideChainIndicator>
    <SafeShieldProvider isDisabled>
      <BulkExecuteContent {...props} onClose={onClose} />
    </SafeShieldProvider>
  </ModalDialog>
)

export default PrivateBulkExecuteDialog
