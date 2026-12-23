import type { ReactElement, ReactNode } from 'react'
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import CopyButton from '@/components/common/CopyButton'
import useSafeAddress from '@/hooks/useSafeAddress'
import useChainId from '@/hooks/useChainId'
import { isTronChain, toTronBase58Sync } from '@/utils/tron'
import { SIMPLESWAP_EXPIRY_WARNING } from '../../constants'
import type { SimpleSwapMode } from '../../types'

type DepositStepsProps = {
  mode: SimpleSwapMode
}

const STEPS_TITLE = 'How it works'

const SafeRecipientStep = (): ReactElement => {
  const chainId = useChainId()
  const hexSafeAddress = useSafeAddress()
  // SimpleSwap only accepts base58 (T…) Tron addresses, regardless of the user's display setting
  const safeAddress = isTronChain(chainId) ? toTronBase58Sync(hexSafeAddress) : hexSafeAddress

  return (
    <Box>
      <Typography variant="body2">Enter your Safe address as the recipient</Typography>
      {safeAddress && (
        <Stack direction="row" alignItems="center" gap={0.5}>
          <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-all' }}>
            {safeAddress}
          </Typography>
          <CopyButton text={safeAddress} initialToolTipText="Copy Safe address" />
        </Stack>
      )}
    </Box>
  )
}

const BridgeRecipientStep = (): ReactElement => (
  <Box>
    <Typography variant="body2">Enter a recipient address you control on the destination network</Typography>
    <Typography variant="body2" color="warning.main">
      Your Safe address may not exist on other networks. Don&apos;t use it unless you&apos;re sure.
    </Typography>
  </Box>
)

const getSteps = (mode: SimpleSwapMode): ReactNode[] => [
  mode === 'swap' ? <SafeRecipientStep key="recipient" /> : <BridgeRecipientStep key="recipient" />,
  <Typography key="deposit" variant="body2">
    Copy the deposit address and amount shown by SimpleSwap
  </Typography>,
  <Typography key="transfer" variant="body2">
    Create a transfer from this Safe to the deposit address and collect the required owner signatures
  </Typography>,
]

const StepsList = ({ mode }: DepositStepsProps): ReactElement => (
  <Stack component="ol" gap={1.5} sx={{ m: 0, pl: 2.5 }}>
    {getSteps(mode).map((step, index) => (
      <li key={index}>{step}</li>
    ))}
  </Stack>
)

const DepositSteps = ({ mode }: DepositStepsProps): ReactElement => {
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('md'))

  return (
    <Stack gap={2}>
      {isMobile ? (
        <Accordion defaultExpanded disableGutters>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Typography variant="subtitle2" fontWeight={700}>
              {STEPS_TITLE}
            </Typography>
          </AccordionSummary>
          <AccordionDetails>
            <StepsList mode={mode} />
          </AccordionDetails>
        </Accordion>
      ) : (
        <Box>
          <Typography variant="subtitle2" fontWeight={700} mb={1.5}>
            {STEPS_TITLE}
          </Typography>
          <StepsList mode={mode} />
        </Box>
      )}

      <Alert severity="warning">{SIMPLESWAP_EXPIRY_WARNING}</Alert>
    </Stack>
  )
}

export default DepositSteps
