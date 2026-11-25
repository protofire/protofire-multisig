import { useEffect, useRef, useState } from 'react'
import { useWeb3ReadOnly } from '@/hooks/wallets/web3ReadOnly'
import { checkExecution } from '../services/checkExecution'

export type ExecutionIssue = 'failed' | 'unseen'

// With the 15 s polling of the details page, ~2.5 minutes without the node seeing the transaction.
// Transactions sent through a private RPC stay unseen until mined, so this only raises a warning.
export const UNSEEN_AFTER_MISSED_POLLS = 10

type MissedPolls = { hash?: string; lastPoll?: unknown; count: number }

const countMissedPoll = (missed: MissedPolls, hash: string, poll: unknown, isMissing: boolean): MissedPolls => {
  const current = missed.hash === hash ? missed : { hash, count: 0 }
  if (!isMissing) return { hash, lastPoll: poll, count: 0 }
  if (current.count > 0 && current.lastPoll === poll) return current
  return { hash, lastPoll: poll, count: current.count + 1 }
}

/**
 * Re-checks a submitted execution on every `pollTrigger` change. Reports `failed` for a reverted receipt and
 * `unseen` when the node has not seen the transaction for UNSEEN_AFTER_MISSED_POLLS polls in a row.
 * Re-runs that are not poll ticks (e.g. a new provider) do not count as missed polls.
 */
export const usePrivateExecutionCheck = (
  executionTxHash: string | undefined,
  pollTrigger: unknown,
): ExecutionIssue | undefined => {
  const web3ReadOnly = useWeb3ReadOnly()
  const [issue, setIssue] = useState<{ hash: string; issue: ExecutionIssue }>()
  const missedRef = useRef<MissedPolls>({ count: 0 })

  useEffect(() => {
    if (!executionTxHash || !web3ReadOnly) return
    let isCurrent = true

    checkExecution(web3ReadOnly, executionTxHash)
      .then((lookup) => {
        if (!isCurrent) return
        missedRef.current = countMissedPoll(missedRef.current, executionTxHash, pollTrigger, lookup === 'missing')

        if (lookup === 'failed') {
          setIssue({ hash: executionTxHash, issue: 'failed' })
        } else if (missedRef.current.count >= UNSEEN_AFTER_MISSED_POLLS) {
          setIssue({ hash: executionTxHash, issue: 'unseen' })
        } else {
          setIssue(undefined)
        }
      })
      .catch(() => undefined)

    return () => {
      isCurrent = false
    }
  }, [executionTxHash, web3ReadOnly, pollTrigger])

  return issue && issue.hash === executionTxHash ? issue.issue : undefined
}
