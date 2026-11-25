import { Interface, getAddress } from 'ethers'
import { encodeMultiSendData } from '@safe-global/protocol-kit/dist/src/utils'
import type { DecodedCall, PrivateSafeTxData } from '../../types'
import { decodePrivateCalldata } from '../decodeCalldata'

const iface = new Interface([
  'function transfer(address to, uint256 value)',
  'function safeTransferFrom(address from, address to, uint256 tokenId)',
  'function safeTransferFrom(address from, address to, uint256 tokenId, bytes data)',
  'function upgradeTo(address implementation)',
  'function multiSend(bytes transactions)',
])

const TOKEN = getAddress('0x6b175474e89094c44da98b954eedeac495271d0f')
const MULTI_SEND = getAddress('0x40a2accbd92bca938b02010e17a5b8929b49130d')
const RECIPIENT_A = getAddress('0x1111111111111111111111111111111111111111')
const RECIPIENT_B = getAddress('0x2222222222222222222222222222222222222222')
const IMPLEMENTATION = getAddress('0xd9db270c1b5e3bd161e8c8503c55ceabee709552')

type Tx = Pick<PrivateSafeTxData, 'to' | 'data' | 'operation' | 'value'>

const makeTx = (data: string, overrides: Partial<Tx> = {}): Tx => ({
  to: TOKEN,
  value: '0',
  operation: 0,
  data,
  ...overrides,
})

const transferData = (to: string, value: bigint) => iface.encodeFunctionData('transfer', [to, value])

const encodeMultiSend = (txs: Array<{ to: string; value: string; data: string; operation: 0 | 1 }>) =>
  iface.encodeFunctionData('multiSend', [encodeMultiSendData(txs)])

const asCall = (decoded: DecodedCall) => {
  if (decoded.kind !== 'call') throw new Error(`Expected call, got ${decoded.kind}`)
  return decoded
}

const asMultiSend = (decoded: DecodedCall) => {
  if (decoded.kind !== 'multisend') throw new Error(`Expected multisend, got ${decoded.kind}`)
  return decoded
}

describe('decodePrivateCalldata', () => {
  it('decodes empty data as a native transfer', () => {
    expect(decodePrivateCalldata(makeTx('0x', { value: '1000' }))).toEqual({ kind: 'native-transfer' })
  })

  it('decodes upgradeTo with a matching re-encoding', () => {
    const data = iface.encodeFunctionData('upgradeTo', [IMPLEMENTATION])

    const decoded = asCall(decodePrivateCalldata(makeTx(data)))

    expect(decoded.method).toBe('upgradeTo')
    expect(decoded.params).toEqual([{ name: 'implementation', type: 'address', value: IMPLEMENTATION }])
    expect(decoded.reencodeMatches).toBe(true)
  })

  it('flags a trailing extra byte as a re-encoding mismatch', () => {
    const data = `${iface.encodeFunctionData('upgradeTo', [IMPLEMENTATION])}00`

    const decoded = asCall(decodePrivateCalldata(makeTx(data)))

    expect(decoded.method).toBe('upgradeTo')
    expect(decoded.reencodeMatches).toBe(false)
  })

  it('decodes uppercase hex calldata', () => {
    const data = `0x${transferData(RECIPIENT_A, 5n).slice(2).toUpperCase()}`

    const decoded = asCall(decodePrivateCalldata(makeTx(data)))

    expect(decoded.method).toBe('transfer')
    expect(decoded.reencodeMatches).toBe(true)
  })

  it('formats uints as decimal strings and bytes as hex', () => {
    const data = iface.encodeFunctionData('safeTransferFrom(address,address,uint256,bytes)', [
      RECIPIENT_A,
      RECIPIENT_B,
      12345678901234567890n,
      '0xcafe',
    ])

    const decoded = asCall(decodePrivateCalldata(makeTx(data)))

    expect(decoded.method).toBe('safeTransferFrom')
    expect(decoded.params).toEqual([
      { name: 'from', type: 'address', value: RECIPIENT_A },
      { name: 'to', type: 'address', value: RECIPIENT_B },
      { name: 'tokenId', type: 'uint256', value: '12345678901234567890' },
      { name: 'data', type: 'bytes', value: '0xcafe' },
    ])
  })

  it('picks the safeTransferFrom overload by selector', () => {
    const data = iface.encodeFunctionData('safeTransferFrom(address,address,uint256)', [RECIPIENT_A, RECIPIENT_B, 1n])

    const decoded = asCall(decodePrivateCalldata(makeTx(data)))

    expect(decoded.params.map((param) => param.type)).toEqual(['address', 'address', 'uint256'])
    expect(decoded.reencodeMatches).toBe(true)
  })

  it('decodes a MultiSend of two transfers', () => {
    const data = encodeMultiSend([
      { to: TOKEN, value: '0', data: transferData(RECIPIENT_A, 1n), operation: 0 },
      { to: TOKEN, value: '7', data: transferData(RECIPIENT_B, 2n), operation: 0 },
    ])

    const decoded = asMultiSend(decodePrivateCalldata(makeTx(data, { to: MULTI_SEND, operation: 1 })))

    expect(decoded.reencodeMatches).toBe(true)
    expect(decoded.calls).toHaveLength(2)
    expect(decoded.calls.map((call) => call.decoded.kind)).toEqual(['call', 'call'])
    expect(decoded.calls[1]).toMatchObject({ to: TOKEN, value: '7', operation: 0 })
    expect(asCall(decoded.calls[0].decoded).params[0]).toEqual({ name: 'to', type: 'address', value: RECIPIENT_A })
    expect(asCall(decoded.calls[1].decoded).params[1]).toEqual({ name: 'value', type: 'uint256', value: '2' })
  })

  it('decodes MultiSend inner native transfers and unknown calls', () => {
    const data = encodeMultiSend([
      { to: RECIPIENT_A, value: '100', data: '0x', operation: 0 },
      { to: TOKEN, value: '0', data: '0xdeadbeef', operation: 1 },
    ])

    const decoded = asMultiSend(decodePrivateCalldata(makeTx(data, { to: MULTI_SEND, operation: 1 })))

    expect(decoded.calls).toEqual([
      { to: RECIPIENT_A, value: '100', operation: 0, decoded: { kind: 'native-transfer' } },
      { to: TOKEN, value: '0', operation: 1, decoded: { kind: 'unknown', selector: '0xdeadbeef' } },
    ])
  })

  it('does not recurse into a nested MultiSend', () => {
    const inner = encodeMultiSend([{ to: TOKEN, value: '0', data: transferData(RECIPIENT_A, 1n), operation: 0 }])
    const data = encodeMultiSend([{ to: MULTI_SEND, value: '0', data: inner, operation: 1 }])

    const decoded = asMultiSend(decodePrivateCalldata(makeTx(data, { to: MULTI_SEND, operation: 1 })))
    const nested = asCall(decoded.calls[0].decoded)

    expect(nested.method).toBe('multiSend')
    const [innerPacked] = iface.decodeFunctionData('multiSend', inner)
    expect(nested.params).toEqual([{ name: 'transactions', type: 'bytes', value: innerPacked }])
    expect(nested.reencodeMatches).toBe(true)
  })

  it('flags trailing bytes after the packed MultiSend transactions', () => {
    const data = `${encodeMultiSend([{ to: TOKEN, value: '0', data: transferData(RECIPIENT_A, 1n), operation: 0 }])}ff`

    const decoded = decodePrivateCalldata(makeTx(data, { to: MULTI_SEND, operation: 1 }))

    expect(decoded.kind === 'unknown' || (decoded.kind === 'multisend' && !decoded.reencodeMatches)).toBe(true)
  })

  it('treats MultiSend entries with an invalid operation as unknown', () => {
    const packed = encodeMultiSendData([{ to: TOKEN, value: '0', data: '0x', operation: 0 }])
    const data = iface.encodeFunctionData('multiSend', [`0x02${packed.slice(4)}`])

    expect(decodePrivateCalldata(makeTx(data, { to: MULTI_SEND, operation: 1 }))).toEqual({
      kind: 'unknown',
      selector: '0x8d80ff0a',
    })
  })

  it('treats a MultiSend with truncated packed data as unknown or mismatched', () => {
    const packed = encodeMultiSendData([{ to: TOKEN, value: '0', data: transferData(RECIPIENT_A, 1n), operation: 0 }])
    const data = iface.encodeFunctionData('multiSend', [packed.slice(0, 60)])

    const decoded = decodePrivateCalldata(makeTx(data, { to: MULTI_SEND, operation: 1 }))

    expect(decoded.kind === 'unknown' || (decoded.kind === 'multisend' && !decoded.reencodeMatches)).toBe(true)
  })

  it('returns unknown with the selector for unknown functions', () => {
    expect(decodePrivateCalldata(makeTx('0xdeadbeef00000000'))).toEqual({ kind: 'unknown', selector: '0xdeadbeef' })
  })

  it('returns unknown with the available prefix for data shorter than a selector', () => {
    expect(decodePrivateCalldata(makeTx('0x1234'))).toEqual({ kind: 'unknown', selector: '0x1234' })
  })

  it('returns unknown for a known selector with malformed arguments', () => {
    expect(decodePrivateCalldata(makeTx('0xa9059cbb00'))).toEqual({ kind: 'unknown', selector: '0xa9059cbb' })
  })

  it('never throws on non-hex input', () => {
    expect(() => decodePrivateCalldata(makeTx('0xzzzzzzzzzz'))).not.toThrow()
    expect(decodePrivateCalldata(makeTx('0xzzzzzzzzzz')).kind).toBe('unknown')
  })
})
