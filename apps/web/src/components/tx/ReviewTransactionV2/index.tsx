import { useContext } from 'react'
import { SafeTxContext } from '@/components/tx-flow/SafeTxProvider'
import ReviewTransactionSkeleton from './ReviewTransactionSkeleton'
import useTxPreview from '../confirmation-views/useTxPreview'
import type { ReviewTransactionContentProps } from './ReviewTransactionContent'
import ReviewTransactionContent from './ReviewTransactionContent'
import { TxFlowStep } from '@/components/tx-flow/TxFlowStep'
import { TxFlowContext } from '@/components/tx-flow/TxFlowProvider'
import ErrorTransactionPreview from './ErrorTransactionPreview'
import { useLoadFeature } from '@/features/__core__'
import { PrivateQueueFeature } from '@/features/private-queue'

export type ReviewTransactionProps = {
  title?: string
} & ReviewTransactionContentProps

const PrivateReviewTransaction = () => {
  const { onFlowSubmit } = useContext(TxFlowContext)
  const { PrivateTxReview } = useLoadFeature(PrivateQueueFeature)

  return <PrivateTxReview onSubmit={onFlowSubmit} />
}

const PublicReviewTransaction = ({ title, ...props }: ReviewTransactionProps) => {
  const { safeTx, safeTxError } = useContext(SafeTxContext)
  const { txId, txDetails, txDetailsLoading } = useContext(TxFlowContext)
  const [txPreview, txPreviewError, txPreviewLoading] = useTxPreview(safeTx?.data, undefined, txId)

  // Show skeleton if: no safeTx yet, or still loading, or there was an error loading preview
  if ((!safeTx && !safeTxError) || txDetailsLoading || txPreviewLoading) {
    return <ReviewTransactionSkeleton />
  }

  if (txPreviewError) {
    return <ErrorTransactionPreview />
  }

  return (
    <TxFlowStep title={title ?? 'Confirm transaction'}>
      <ReviewTransactionContent {...props} txDetails={txDetails} txPreview={txPreview}>
        {props.children}
      </ReviewTransactionContent>
    </TxFlowStep>
  )
}

const ReviewTransaction = (props: ReviewTransactionProps) => {
  const { isPrivateFlow } = useContext(TxFlowContext)

  return isPrivateFlow ? <PrivateReviewTransaction /> : <PublicReviewTransaction {...props} />
}

export default ReviewTransaction
