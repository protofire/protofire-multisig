import { Interface } from 'ethers'
import type { FunctionFragment, Result } from 'ethers'
import { decodeMultiSendData, encodeMultiSendData } from '@safe-global/protocol-kit/dist/src/utils'
import { isMultiSendCalldata } from '@/utils/transaction-calldata'
import type { DecodedCall, DecodedParam, PrivateSafeTxData } from '../types'

type MultiSendCall = Extract<DecodedCall, { kind: 'multisend' }>['calls'][number]

const SELECTOR_LENGTH = 10

const KNOWN_FUNCTIONS = new Interface([
  'function transfer(address to, uint256 value)',
  'function approve(address spender, uint256 value)',
  'function transferFrom(address from, address to, uint256 value)',
  'function safeTransferFrom(address from, address to, uint256 tokenId)',
  'function safeTransferFrom(address from, address to, uint256 tokenId, bytes data)',
  'function upgradeTo(address implementation)',
  'function upgradeToAndCall(address implementation, bytes data)',
  'function addOwnerWithThreshold(address owner, uint256 _threshold)',
  'function removeOwner(address prevOwner, address owner, uint256 _threshold)',
  'function swapOwner(address prevOwner, address oldOwner, address newOwner)',
  'function changeThreshold(uint256 _threshold)',
  'function enableModule(address module)',
  'function disableModule(address prevModule, address module)',
  'function setGuard(address guard)',
  'function setFallbackHandler(address handler)',
  'function multiSend(bytes transactions)',
])

const FRAGMENTS_BY_SELECTOR = new Map<string, FunctionFragment>(
  KNOWN_FUNCTIONS.fragments
    .filter((fragment): fragment is FunctionFragment => fragment.type === 'function')
    .map((fragment) => [fragment.selector, fragment]),
)

const isEmptyData = (data: string): boolean => data === '0x' || data === ''

const toParams = (fragment: FunctionFragment, args: Result): DecodedParam[] =>
  fragment.inputs.map((input, index) => ({
    name: input.name,
    type: input.type,
    value: String(args[index]),
  }))

const decodeCall = (data: string): DecodedCall => {
  if (isEmptyData(data)) return { kind: 'native-transfer' }

  const selector = data.slice(0, SELECTOR_LENGTH)
  const fragment = FRAGMENTS_BY_SELECTOR.get(selector)
  if (!fragment) return { kind: 'unknown', selector }

  try {
    const args = KNOWN_FUNCTIONS.decodeFunctionData(fragment, data)
    return {
      kind: 'call',
      method: fragment.name,
      params: toParams(fragment, args),
      reencodeMatches: KNOWN_FUNCTIONS.encodeFunctionData(fragment, args).toLowerCase() === data,
    }
  } catch {
    return { kind: 'unknown', selector }
  }
}

const isOperation = (operation: number): operation is 0 | 1 => operation === 0 || operation === 1

const decodeMultiSend = (data: string): DecodedCall => {
  const selector = data.slice(0, SELECTOR_LENGTH)
  try {
    const txs = decodeMultiSendData(data)
    if (!txs.every((tx) => tx.operation !== undefined && isOperation(tx.operation))) {
      return { kind: 'unknown', selector }
    }

    const calls = txs.map<MultiSendCall>((tx) => ({
      to: tx.to,
      value: tx.value,
      operation: tx.operation === 1 ? 1 : 0,
      decoded: decodeCall(tx.data.toLowerCase()),
    }))
    const reencoded = KNOWN_FUNCTIONS.encodeFunctionData('multiSend', [encodeMultiSendData(txs)])

    return { kind: 'multisend', calls, reencodeMatches: reencoded.toLowerCase() === data }
  } catch {
    return { kind: 'unknown', selector }
  }
}

export const decodePrivateCalldata = (
  tx: Pick<PrivateSafeTxData, 'to' | 'data' | 'operation' | 'value'>,
): DecodedCall => {
  const data = tx.data.toLowerCase()
  return isMultiSendCalldata(data) ? decodeMultiSend(data) : decodeCall(data)
}
