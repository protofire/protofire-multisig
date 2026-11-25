import { useMemo, type ReactElement } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import EthHashInfo from '@/components/common/EthHashInfo'
import FieldsGrid from '@/components/tx/FieldsGrid'
import ErrorMessage from '@/components/tx/ErrorMessage'
import { DelegateCallWarning } from '@/components/transactions/Warning'
import { HexEncodedData } from '@/components/transactions/HexEncodedData'
import { useChain } from '@/hooks/useChains'
import { Operation } from '@safe-global/store/gateway/types'
import { formatVisualAmount } from '@safe-global/utils/utils/formatters'
import { decodePrivateCalldata } from '../../services/decodeCalldata'
import { getSummaryWarnings } from '../../services/summaryWarnings'
import type { DecodedCall, DecodedParam, PrivateSafeTxData } from '../../types'

const MISMATCH_WARNING = 'The decoded data does not match the raw calldata. Do not sign unless you verified it.'
const UNOFFICIAL_BATCH_WARNING =
  'This transaction looks like a batch but does not go through an official MultiSend contract. The listed calls may not be what it executes.'
const REFUND_WARNING =
  'This transaction pays a gas refund from the Safe. Do not sign unless you expect this refund and its receiver.'
const EMPTY_DATA = '0x'

const OPERATION_LABELS: Record<0 | 1, string> = { 0: 'Call', 1: 'Delegate call' }

type PrivateTxSummaryProps = {
  tx: PrivateSafeTxData
  chainId: string
  safeVersion?: string | null
}

const NativeValue = ({ value, chainId }: { value: string; chainId: string }): ReactElement => {
  const chain = useChain(chainId)
  const decimals = chain?.nativeCurrency.decimals ?? 18
  const symbol = chain?.nativeCurrency.symbol ?? ''

  return (
    <Typography variant="body2">
      {formatVisualAmount(value, decimals)} {symbol}
    </Typography>
  )
}

const AddressValue = ({ address, chainId }: { address: string; chainId: string }): ReactElement => (
  <EthHashInfo address={address} chainId={chainId} shortAddress={false} showCopyButton hasExplorer avatarSize={20} />
)

const ParamValue = ({ param, chainId }: { param: DecodedParam; chainId: string }): ReactElement =>
  param.type === 'address' ? (
    <AddressValue address={param.value} chainId={chainId} />
  ) : (
    <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>
      {param.value}
    </Typography>
  )

const SummaryFields = ({
  to,
  value,
  operation,
  chainId,
}: {
  to: string
  value: string
  operation: 0 | 1
  chainId: string
}): ReactElement => (
  <>
    <FieldsGrid title="To">
      <AddressValue address={to} chainId={chainId} />
    </FieldsGrid>
    <FieldsGrid title="Value">
      <NativeValue value={value} chainId={chainId} />
    </FieldsGrid>
    <FieldsGrid title="Operation">
      <Typography variant="body2">{OPERATION_LABELS[operation]}</Typography>
    </FieldsGrid>
  </>
)

const GasParams = ({ tx, chainId }: { tx: PrivateSafeTxData; chainId: string }): ReactElement => (
  <>
    <FieldsGrid title="SafeTxGas">
      <Typography variant="body2">{tx.safeTxGas}</Typography>
    </FieldsGrid>
    <FieldsGrid title="BaseGas">
      <Typography variant="body2">{tx.baseGas}</Typography>
    </FieldsGrid>
    <FieldsGrid title="GasPrice">
      <Typography variant="body2">{tx.gasPrice}</Typography>
    </FieldsGrid>
    <FieldsGrid title="GasToken">
      <AddressValue address={tx.gasToken} chainId={chainId} />
    </FieldsGrid>
    <FieldsGrid title="RefundReceiver">
      <AddressValue address={tx.refundReceiver} chainId={chainId} />
    </FieldsGrid>
  </>
)

const DecodedCallView = ({ decoded, chainId }: { decoded: DecodedCall; chainId: string }): ReactElement => {
  switch (decoded.kind) {
    case 'native-transfer':
      return <Typography variant="body2">Native token transfer</Typography>
    case 'unknown':
      return <Typography variant="body2">Unknown method {decoded.selector}</Typography>
    case 'call':
      return (
        <Stack gap={1}>
          <Typography variant="body2" fontWeight="bold">
            {decoded.method}
          </Typography>
          {decoded.params.map((param, index) => (
            <FieldsGrid key={index} title={`${param.name} (${param.type})`}>
              <ParamValue param={param} chainId={chainId} />
            </FieldsGrid>
          ))}
        </Stack>
      )
    case 'multisend':
      return (
        <Stack gap={2}>
          <Typography variant="body2" fontWeight="bold">
            Batch of {decoded.calls.length} calls
          </Typography>
          {decoded.calls.map((call, index) => (
            <Box key={index} sx={{ border: 1, borderColor: 'border.light', borderRadius: 1, p: 2 }}>
              <Stack gap={1}>
                <Typography variant="body2" color="text.secondary">
                  Call {index + 1}
                </Typography>
                <SummaryFields to={call.to} value={call.value} operation={call.operation} chainId={chainId} />
                <DecodedCallView decoded={call.decoded} chainId={chainId} />
              </Stack>
            </Box>
          ))}
        </Stack>
      )
  }
}

const PrivateTxSummary = ({ tx, chainId, safeVersion }: PrivateTxSummaryProps): ReactElement => {
  const decoded = useMemo(() => decodePrivateCalldata(tx), [tx])
  const warnings = useMemo(
    () => getSummaryWarnings({ tx, decoded, chainId, safeVersion }),
    [tx, decoded, chainId, safeVersion],
  )
  const delegateCallTxData = {
    to: { value: tx.to },
    operation: Operation.DELEGATE,
    trustedDelegateCallTarget: !warnings.includes('untrusted-delegate-call'),
  }

  return (
    <Stack gap={2} data-testid="private-tx-summary" data-dd-privacy="hidden">
      {tx.operation === 1 && <DelegateCallWarning txData={delegateCallTxData} showWarning />}

      {warnings.includes('reencode-mismatch') && <ErrorMessage level="warning">{MISMATCH_WARNING}</ErrorMessage>}

      {warnings.includes('unofficial-batch') && <ErrorMessage level="warning">{UNOFFICIAL_BATCH_WARNING}</ErrorMessage>}

      {warnings.includes('gas-refund') && <ErrorMessage level="warning">{REFUND_WARNING}</ErrorMessage>}

      <SummaryFields to={tx.to} value={tx.value} operation={tx.operation} chainId={chainId} />

      <FieldsGrid title="Nonce">
        <Typography variant="body2">{tx.nonce}</Typography>
      </FieldsGrid>

      {warnings.includes('custom-gas-params') && <GasParams tx={tx} chainId={chainId} />}

      <DecodedCallView decoded={decoded} chainId={chainId} />

      {tx.data !== EMPTY_DATA && (
        <FieldsGrid title="Raw data">
          <HexEncodedData hexData={tx.data} />
        </FieldsGrid>
      )}
    </Stack>
  )
}

export default PrivateTxSummary
