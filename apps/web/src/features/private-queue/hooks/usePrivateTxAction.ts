import { useCallback, useState } from 'react'
import { asError } from '@safe-global/utils/services/exceptions/utils'
import { isWalletRejection } from '@/utils/wallets'

/**
 * Runs a sign/execute action, tracking its progress. Wallet rejections are silent, other errors are kept for display.
 */
export const usePrivateTxAction = () => {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<Error>()

  const runAction = useCallback(async (action: () => Promise<void>) => {
    setIsSubmitting(true)
    setSubmitError(undefined)
    try {
      await action()
    } catch (error) {
      const err = asError(error)
      if (!isWalletRejection(err)) setSubmitError(err)
    } finally {
      setIsSubmitting(false)
    }
  }, [])

  return { isSubmitting, submitError, runAction }
}
