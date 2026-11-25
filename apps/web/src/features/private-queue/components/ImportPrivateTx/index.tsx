import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useStore } from 'react-redux'
import { Button, Paper, Skeleton, Stack, Typography } from '@mui/material'
import useAsync from '@safe-global/utils/hooks/useAsync'
import ErrorMessage from '@/components/tx/ErrorMessage'
import { AppRoutes } from '@/config/routes'
import { takePrivateLink } from '@/config/privateLinkCapture'
import { useUrlChainId } from '@/hooks/useChainId'
import useChains from '@/hooks/useChains'
import { useAppDispatch, type RootState } from '@/store'
import { selectPrivateTx, setPrivateQueueMode, upsertPrivateTx } from '../../store'
import { usePrivateQueueModeFor } from '../../hooks/usePrivateQueueMode'
import { useOnChainSafeState } from '../../hooks/useOnChainSafeState'
import { decodePrivateTxLink } from '../../services/linkCodec'
import { IMPORT_ERRORS, verifyImportedPayload } from '../../services/evaluatePrivateTx'
import type { PrivateTxLinkPayload, PrivateTxRecord } from '../../types'

const decodeLink = (link?: string): Promise<PrivateTxLinkPayload> =>
  link ? decodePrivateTxLink(link) : Promise.reject(new Error('No private transaction link'))

const getImportError = ({
  decodeError,
  isChainMismatch,
  onChainError,
  verificationError,
}: {
  decodeError?: Error
  isChainMismatch: boolean
  onChainError?: Error
  verificationError?: string
}): string | undefined => {
  if (decodeError || isChainMismatch) return IMPORT_ERRORS.invalidLink
  if (onChainError) return IMPORT_ERRORS.safeUnavailable
  return verificationError
}

type CapturedLink = { isTaken: boolean; link?: string }

const useCapturedLink = (): CapturedLink => {
  const [captured, setCaptured] = useState<CapturedLink>({ isTaken: false })
  const takenRef = useRef(false)

  useEffect(() => {
    if (takenRef.current) return
    takenRef.current = true
    setCaptured({ isTaken: true, link: takePrivateLink() })
  }, [])

  useEffect(() => {
    const onHashChange = () => {
      const link = takePrivateLink()
      if (link) setCaptured({ isTaken: true, link })
    }
    window.addEventListener('hashchange', onHashChange, true)
    return () => window.removeEventListener('hashchange', onHashChange, true)
  }, [])

  return captured
}

const useImportedRecord = () => {
  const { isTaken, link } = useCapturedLink()
  const urlChainId = useUrlChainId()
  const { loading: chainsLoading } = useChains()

  const [payload, decodeError] = useAsync(() => (isTaken ? decodeLink(link) : undefined), [isTaken, link])
  const isChainMatch = !!payload && payload.chainId === urlChainId
  const isChainMismatch = !!payload && !chainsLoading && !isChainMatch

  const [onChainState, onChainError] = useOnChainSafeState(
    isChainMatch ? payload.chainId : undefined,
    isChainMatch ? payload.safe : undefined,
  )

  const result = useMemo(
    () => (payload && onChainState ? verifyImportedPayload(payload, onChainState) : undefined),
    [payload, onChainState],
  )

  const error = getImportError({
    decodeError,
    isChainMismatch,
    onChainError,
    verificationError: result && !result.ok ? result.error : undefined,
  })

  return {
    link,
    record: result?.ok ? result.record : undefined,
    error,
    safeAddress: isChainMatch ? payload.safe : undefined,
  }
}

const ImportPrivateTx = (): ReactElement => {
  const router = useRouter()
  const dispatch = useAppDispatch()
  const store = useStore<RootState>()
  const { link, record, error, safeAddress } = useImportedRecord()
  const mode = usePrivateQueueModeFor(record?.chainId, record?.safeAddress)
  const savedLinkRef = useRef<string | undefined>(undefined)

  const shortName = typeof router.query.chain === 'string' ? router.query.chain : ''
  const safeQuery = record ? `${shortName}:${record.safeAddress}` : ''

  useEffect(() => {
    if (!record || mode !== 'links' || savedLinkRef.current === link) return
    savedLinkRef.current = link

    dispatch(upsertPrivateTx(record))
    const stored = selectPrivateTx(store.getState(), record.chainId, record.safeAddress, record.safeTxHash)
    router.replace({ pathname: AppRoutes.transactions.private, query: { safe: safeQuery, id: stored?.localId } })
  }, [link, record, mode, dispatch, store, router, safeQuery])

  const handleTurnOn = (target: PrivateTxRecord) =>
    dispatch(setPrivateQueueMode({ chainId: target.chainId, safeAddress: target.safeAddress, mode: 'links' }))

  const backLink = safeAddress
    ? {
        label: 'Back to transactions',
        href: { pathname: AppRoutes.transactions.queue, query: { safe: `${shortName}:${safeAddress}` } },
      }
    : { label: 'Back to accounts', href: { pathname: AppRoutes.welcome.accounts } }

  const handleCancel = () => router.replace({ pathname: AppRoutes.home, query: { safe: safeQuery } })

  return (
    <Paper sx={{ p: 4 }} data-testid="import-private-tx" data-dd-privacy="hidden">
      <Stack gap={3}>
        <Typography variant="h4" fontWeight={700}>
          Import private transaction
        </Typography>

        {error ? (
          <>
            <ErrorMessage>{error}</ErrorMessage>
            <Stack direction="row" justifyContent="flex-end">
              <Link href={backLink.href} passHref legacyBehavior>
                <Button variant="outlined">{backLink.label}</Button>
              </Link>
            </Stack>
          </>
        ) : record && mode === 'off' ? (
          <>
            <Typography>
              This transaction was shared privately. Turn on the private queue for this Safe in this browser?
            </Typography>
            <Stack direction="row" gap={2} justifyContent="flex-end">
              <Button variant="outlined" onClick={handleCancel}>
                Cancel
              </Button>
              <Button variant="contained" onClick={() => handleTurnOn(record)}>
                Turn on
              </Button>
            </Stack>
          </>
        ) : (
          <Skeleton variant="rounded" height={80} />
        )}
      </Stack>
    </Paper>
  )
}

export default ImportPrivateTx
