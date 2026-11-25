import type { JsonRpcProvider } from 'ethers'

export type ExecutionLookup = 'mined' | 'failed' | 'pending' | 'missing'

/**
 * Looks up an execution transaction on the read-only RPC: a receipt tells whether it succeeded,
 * a known transaction without a receipt is pending, and neither means the node does not know it.
 */
export const checkExecution = async (provider: JsonRpcProvider, executionTxHash: string): Promise<ExecutionLookup> => {
  const receipt = await provider.getTransactionReceipt(executionTxHash)
  if (receipt) return receipt.status === 0 ? 'failed' : 'mined'

  const transaction = await provider.getTransaction(executionTxHash)
  return transaction ? 'pending' : 'missing'
}
