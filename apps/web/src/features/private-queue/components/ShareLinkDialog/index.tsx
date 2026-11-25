import { useCallback, useMemo, type ReactElement } from 'react'
import { Button, DialogActions, DialogContent, Stack, TextField } from '@mui/material'
import ModalDialog from '@/components/common/ModalDialog'
import CopyTooltip from '@/components/common/CopyTooltip'
import ErrorMessage from '@/components/tx/ErrorMessage'
import { useChain } from '@/hooks/useChains'
import useAsync from '@safe-global/utils/hooks/useAsync'
import { MAX_PRIVATE_JSON_LENGTH, MAX_PRIVATE_LINK_LENGTH, MESSENGER_SAFE_LINK_LENGTH } from '../../constants'
import { buildPrivateTxShareUrl, encodePrivateTxLink, payloadToJson } from '../../services/linkCodec'
import { recordToPayload } from '../../services/privateTxActions'
import type { PrivateTxRecord } from '../../types'
import PrivateLinksHelp from '../PrivateLinksHelp'

const TOO_LARGE_ERROR = 'This transaction is too large for a link. Send the .json file instead.'
const ENCODE_ERROR = 'The link could not be created. Send the .json file instead.'
const NOT_SHAREABLE_ERROR = 'This transaction is too large to share.'

type ShareLinkDialogProps = {
  record: PrivateTxRecord
  open: boolean
  onClose: () => void
}

const downloadJson = (json: string, fileName: string) => {
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}

const ShareLinkDialog = ({ record, open, onClose }: ShareLinkDialogProps): ReactElement => {
  const chain = useChain(record.chainId)
  const payload = useMemo(() => recordToPayload(record), [record])

  const json = useMemo(() => payloadToJson(payload), [payload])
  const isNotShareable = json.length > MAX_PRIVATE_JSON_LENGTH

  const [fragment, encodeError] = useAsync(() => encodePrivateTxLink(payload), [payload])
  const isTooLarge = !!fragment && fragment.length > MAX_PRIVATE_LINK_LENGTH
  const shareUrl =
    fragment && chain && !isTooLarge && !isNotShareable
      ? buildPrivateTxShareUrl(window.location.origin, chain.shortName, fragment)
      : undefined
  const isTooLong = !!shareUrl && shareUrl.length > MESSENGER_SAFE_LINK_LENGTH
  const hasLinkError = isNotShareable || isTooLarge || !!encodeError

  const handleDownload = useCallback(() => {
    downloadJson(json, `private-tx-${record.tx.nonce}.json`)
  }, [json, record.tx.nonce])

  return (
    <ModalDialog open={open} onClose={onClose} dialogTitle="Share transaction link" hideChainIndicator>
      <DialogContent data-testid="share-link-dialog" data-dd-privacy="hidden">
        <Stack gap={2} pt={1}>
          {!hasLinkError && (
            <TextField
              label="Share link"
              value={shareUrl ?? ''}
              fullWidth
              multiline
              maxRows={4}
              slotProps={{ htmlInput: { readOnly: true } }}
            />
          )}

          {isNotShareable ? (
            <ErrorMessage>{NOT_SHAREABLE_ERROR}</ErrorMessage>
          ) : (
            <>
              {isTooLarge && <ErrorMessage>{TOO_LARGE_ERROR}</ErrorMessage>}
              {encodeError && <ErrorMessage error={encodeError}>{ENCODE_ERROR}</ErrorMessage>}
            </>
          )}

          <ErrorMessage level="info">
            Anyone with this link can see the transaction. Send it only to co-owners through a private channel.
          </ErrorMessage>

          {isTooLong && (
            <ErrorMessage level="warning">
              This link may be too long for some messengers. Send the .json file instead.
            </ErrorMessage>
          )}

          <PrivateLinksHelp />
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 3 }}>
        {shareUrl ? (
          <CopyTooltip text={shareUrl} initialToolTipText="Copy link">
            <Button variant="outlined">Copy link</Button>
          </CopyTooltip>
        ) : (
          <Button variant="outlined" disabled>
            Copy link
          </Button>
        )}
        <Button variant="outlined" onClick={handleDownload} disabled={isNotShareable}>
          Download .json
        </Button>
        <Button variant="contained" onClick={onClose}>
          Done
        </Button>
      </DialogActions>
    </ModalDialog>
  )
}

export default ShareLinkDialog
