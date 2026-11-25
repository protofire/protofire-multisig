import type { ReactElement } from 'react'
import { Button } from '@mui/material'
import { RiskConfirmation } from '@/components/tx-flow/features/RiskConfirmation'
import ErrorMessage from '@/components/tx/ErrorMessage'
import NonOwnerError from '@/components/tx/shared/errors/NonOwnerError'
import NetworkWarning from '@/components/new-safe/create/NetworkWarning'
import type { PrivateSignerGate } from '../../hooks/usePrivateSignerGate'

const EOA_ONLY_ERROR = 'Private queue supports wallets with a private key (EOA) only.'
const WALLET_CHECK_ERROR = 'Could not check the type of the connected wallet.'

const PrivateSignerNotices = ({ gate }: { gate: PrivateSignerGate }): ReactElement => (
  <>
    <NetworkWarning />
    {gate.signer && !gate.isOwner && <NonOwnerError />}
    {gate.isEoa === false && <ErrorMessage>{EOA_ONLY_ERROR}</ErrorMessage>}
    {gate.eoaCheckError && (
      <ErrorMessage error={gate.eoaCheckError}>
        {WALLET_CHECK_ERROR}{' '}
        <Button size="small" variant="text" onClick={gate.retryEoaCheck}>
          Retry
        </Button>
      </ErrorMessage>
    )}

    {gate.needsRiskConfirmation && gate.safeAnalysis && (
      <ErrorMessage level="warning" title={gate.safeAnalysis.title}>
        {gate.safeAnalysis.description}
      </ErrorMessage>
    )}
    <RiskConfirmation />
  </>
)

export default PrivateSignerNotices
