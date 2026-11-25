import { useMemo, useState, type ReactElement } from 'react'
import { useRouter } from 'next/router'
import {
  Box,
  Button,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import { AppRoutes } from '@/config/routes'
import { POLLING_INTERVAL } from '@/config/constants'
import { stashPrivateLink } from '@/config/privateLinkCapture'
import useSafeInfo from '@/hooks/useSafeInfo'
import { useTransactionsGetTransactionQueueV1Query } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { isTransactionQueuedItem } from '@/utils/transaction-guards'
import useChains from '@/hooks/useChains'
import { usePrivateTxs } from '../../hooks/usePrivateTxs'
import { useEnsurePrivateTxLocalIds } from '../../hooks/useEnsurePrivateTxLocalIds'
import { useHistorySafeTxHashes } from '../../hooks/useHistorySafeTxHashes'
import { useOnChainSafeState } from '../../hooks/useOnChainSafeState'
import { getBulkExecutableRecords, MIN_BULK_SIZE } from '../../services/bulkExecution'
import { decodePrivateTxLink } from '../../services/linkCodec'
import { decodePrivateCalldata } from '../../services/decodeCalldata'
import { evaluatePrivateTx, IMPORT_ERRORS } from '../../services/evaluatePrivateTx'
import { getMethodLabel } from '../../utils/methodLabel'
import { getQueuedMultisigNonces } from '../../utils/historyHashes'
import { PRIVATE_QUEUE_UNAVAILABLE } from '../../constants'
import type { PrivateTxRecord } from '../../types'
import PrivateRpcBanner from '../PrivateRpcBanner'
import PrivateTxStatusChip from '../PrivateTxStatusChip'
import PrivateBulkExecuteDialog from '../PrivateBulkExecuteDialog'

const getLinkChainShortName = (input: string): string | undefined => {
  if (!/^https?:\/\//i.test(input)) return undefined
  try {
    return new URL(input).searchParams.get('chain') ?? undefined
  } catch {
    return undefined
  }
}

const ImportField = (): ReactElement => {
  const router = useRouter()
  const { configs, loading: chainsLoading } = useChains()
  const [value, setValue] = useState('')
  const [error, setError] = useState<string>()

  const resolveShortName = async (input: string): Promise<{ shortName: string } | { error: string }> => {
    const payload = await decodePrivateTxLink(input).catch(() => undefined)
    if (!payload) return { error: IMPORT_ERRORS.invalidLink }

    const shortName = configs.find((chain) => chain.chainId === payload.chainId)?.shortName
    if (!shortName) return { error: PRIVATE_QUEUE_UNAVAILABLE }

    const linkShortName = getLinkChainShortName(input)
    if (linkShortName !== undefined && linkShortName !== shortName) return { error: IMPORT_ERRORS.invalidLink }
    return { shortName }
  }

  const handleImport = async () => {
    setError(undefined)
    const input = value.trim()
    const result = await resolveShortName(input)
    if ('error' in result) {
      setError(result.error)
      return
    }

    stashPrivateLink(input)
    setValue('')
    router.push({ pathname: AppRoutes.privateQueue.import, query: { chain: result.shortName } })
  }

  return (
    <Stack direction="row" gap={1} alignItems="flex-start">
      <TextField
        label="Paste a private link or .json"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        error={!!error}
        helperText={error}
        size="small"
        multiline
        maxRows={4}
        fullWidth
      />
      <Button variant="outlined" onClick={handleImport} disabled={!value.trim() || chainsLoading}>
        Import
      </Button>
    </Stack>
  )
}

const PrivateQueueRows = ({ records }: { records: PrivateTxRecord[] }): ReactElement => {
  const router = useRouter()
  const { safe } = useSafeInfo()
  const historyHashes = useHistorySafeTxHashes(safe.address.value)

  const rows = useMemo(
    () =>
      records.map((record) => ({
        record,
        method: getMethodLabel(decodePrivateCalldata(record.tx)),
        evaluation: evaluatePrivateTx(record, safe, historyHashes),
      })),
    [records, safe, historyHashes],
  )

  const openDetails = ({ localId }: PrivateTxRecord) => {
    if (!localId) return
    router.push({ pathname: AppRoutes.transactions.private, query: { safe: router.query.safe, id: localId } })
  }

  return (
    <Table size="small">
      <TableHead>
        <TableRow>
          <TableCell>Nonce</TableCell>
          <TableCell>Action</TableCell>
          <TableCell>Signatures</TableCell>
          <TableCell>Status</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map(({ record, method, evaluation }) => (
          <TableRow
            key={record.safeTxHash}
            hover
            sx={{ cursor: 'pointer' }}
            onClick={() => openDetails(record)}
            data-testid="private-queue-row"
          >
            <TableCell data-testid="private-queue-nonce">{record.tx.nonce}</TableCell>
            <TableCell>{method}</TableCell>
            <TableCell>{`${evaluation.validSigners.length}/${safe.threshold}`}</TableCell>
            <TableCell>
              <PrivateTxStatusChip status={evaluation.status} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

const BulkExecute = ({ records }: { records: PrivateTxRecord[] }): ReactElement | null => {
  const { safe } = useSafeInfo()
  const safeAddress = safe.address.value
  const [isOpen, setIsOpen] = useState(false)
  const hasCandidates = records.filter((record) => !record.executionTxHash).length >= MIN_BULK_SIZE
  const [onChainState, onChainError] = useOnChainSafeState(
    safe.chainId,
    hasCandidates ? safeAddress : undefined,
    POLLING_INTERVAL,
  )
  const historyHashes = useHistorySafeTxHashes(safeAddress)
  // Keyed by this Safe, unlike the queue store, which keeps the previous Safe's page until the next load succeeds
  const { currentData: queuePage, isError: isQueueError } = useTransactionsGetTransactionQueueV1Query(
    { chainId: safe.chainId, safeAddress },
    { skip: !hasCandidates },
  )
  const isQueueLoaded = !!queuePage && !isQueueError
  const publicQueuedNonces = useMemo(
    () => getQueuedMultisigNonces(queuePage?.results.filter(isTransactionQueuedItem), safeAddress),
    [queuePage, safeAddress],
  )

  // A public transaction may replace or reject a private one, so the run waits for the public queue
  const run = useMemo(
    () =>
      onChainState && isQueueLoaded
        ? getBulkExecutableRecords({
            records,
            safeState: onChainState,
            chainId: safe.chainId,
            safeAddress,
            historySafeTxHashes: historyHashes,
            publicQueuedNonces,
          })
        : [],
    [records, onChainState, isQueueLoaded, safe.chainId, safeAddress, historyHashes, publicQueuedNonces],
  )

  if (!onChainState) return null

  return (
    <>
      {run.length >= MIN_BULK_SIZE && (
        <Button variant="contained" size="small" onClick={() => setIsOpen(true)}>
          {`Bulk execute ${run.length} transactions`}
        </Button>
      )}
      <PrivateBulkExecuteDialog
        open={isOpen}
        onClose={() => setIsOpen(false)}
        records={run}
        onChainState={onChainState}
        isStale={!!onChainError}
      />
    </>
  )
}

const PrivateQueueSection = (): ReactElement => {
  const { safe, safeLoaded } = useSafeInfo()
  const records = usePrivateTxs()
  useEnsurePrivateTxLocalIds(records)

  return (
    <Paper sx={{ p: 3, mb: 3 }} data-testid="private-queue-section" data-dd-privacy="hidden">
      <Stack gap={2}>
        <Stack direction="row" gap={2} alignItems="center" justifyContent="space-between" flexWrap="wrap">
          <Typography variant="h4" fontWeight={700}>
            Private queue
          </Typography>
          {safeLoaded && <BulkExecute records={records} />}
        </Stack>

        <PrivateRpcBanner chainId={safe.chainId} />
        <ImportField />

        {!safeLoaded ? (
          <Skeleton variant="rounded" height={80} />
        ) : records.length > 0 ? (
          <PrivateQueueRows records={records} />
        ) : (
          <Box py={2}>
            <Typography color="text.secondary">No private transactions in this browser yet.</Typography>
          </Box>
        )}
      </Stack>
    </Paper>
  )
}

export default PrivateQueueSection
