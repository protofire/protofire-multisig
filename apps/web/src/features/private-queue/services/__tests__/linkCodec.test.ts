import { faker } from '@faker-js/faker'
import { encodeGzipBase64Url } from '@/utils/fragmentCodec'
import { MAX_PRIVATE_JSON_LENGTH, MAX_PRIVATE_LINK_LENGTH } from '../../constants'
import type { PrivateTxLinkPayload } from '../../types'
import {
  buildPrivateTxShareUrl,
  decodePrivateTxLink,
  encodePrivateTxLink,
  payloadToJson,
  PrivateTxLinkError,
} from '../linkCodec'

const addr = () => faker.finance.ethereumAddress()
const sig = (bytes = 65) => `0x${'ab'.repeat(bytes)}`

const makePayload = (): PrivateTxLinkPayload => ({
  v: 1,
  chainId: '1',
  safe: addr(),
  safeVersion: '1.3.0',
  tx: {
    to: addr(),
    value: '1000',
    data: '0x',
    operation: 0,
    safeTxGas: '0',
    baseGas: '0',
    gasPrice: '0',
    gasToken: '0x0000000000000000000000000000000000000000',
    refundReceiver: '0x0000000000000000000000000000000000000000',
    nonce: 3,
  },
  signatures: [
    { signer: addr(), data: sig() },
    { signer: addr(), data: sig() },
  ],
})

const rejectsWith = async (promise: Promise<unknown>, reason: string) => {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(PrivateTxLinkError)
  expect((error as PrivateTxLinkError).reason).toBe(reason)
}

const encodeRaw = async (value: unknown) => `v1.${await encodeGzipBase64Url(value)}`

describe('linkCodec', () => {
  it('round trips a payload', async () => {
    const payload = makePayload()
    expect(await decodePrivateTxLink(await encodePrivateTxLink(payload))).toEqual(payload)
  })

  it('encodes without a hash and with the v1 prefix', async () => {
    const fragment = await encodePrivateTxLink(makePayload())
    expect(fragment.startsWith('v1.')).toBe(true)
    expect(fragment).not.toContain('#')
  })

  it('decodes a full share url, a #fragment and a bare fragment', async () => {
    const payload = makePayload()
    const fragment = await encodePrivateTxLink(payload)
    const url = buildPrivateTxShareUrl('https://app.example.com', 'eth', fragment)
    expect(url).toBe(`https://app.example.com/private-queue/import?chain=eth#${fragment}`)
    expect(await decodePrivateTxLink(url)).toEqual(payload)
    expect(await decodePrivateTxLink(`#${fragment}`)).toEqual(payload)
    expect(await decodePrivateTxLink(`  ${fragment}\n`)).toEqual(payload)
  })

  it('decodes the json export', async () => {
    const payload = makePayload()
    expect(await decodePrivateTxLink(payloadToJson(payload))).toEqual(payload)
  })

  it('rejects unsupported versions', async () => {
    await rejectsWith(decodePrivateTxLink('v2.abc'), 'unsupported-version')
    await rejectsWith(decodePrivateTxLink('hello'), 'unsupported-version')
  })

  it('rejects too long input', async () => {
    await rejectsWith(decodePrivateTxLink(`v1.${'a'.repeat(MAX_PRIVATE_LINK_LENGTH)}`), 'too-large')
    await rejectsWith(decodePrivateTxLink(`{"v":1,"x":"${'a'.repeat(MAX_PRIVATE_JSON_LENGTH)}"}`), 'too-large')
  })

  it('accepts a .json export longer than the link length cap but within the json cap', async () => {
    const base = makePayload()
    const payload = { ...base, tx: { ...base.tx, data: `0x${'ab'.repeat(150_000)}` } }
    const json = payloadToJson(payload)
    expect(json.length).toBeGreaterThan(MAX_PRIVATE_LINK_LENGTH)
    expect(json.length).toBeLessThan(MAX_PRIVATE_JSON_LENGTH)
    expect(await decodePrivateTxLink(json)).toEqual(payload)
  })

  it('applies the length cap to the fragment only, not the surrounding url', async () => {
    const fragment = await encodePrivateTxLink(makePayload())
    const url = `https://x.io/private-queue/import?chain=eth&${'q'.repeat(MAX_PRIVATE_LINK_LENGTH)}#${fragment}`
    expect(await decodePrivateTxLink(url)).toBeDefined()
  })

  it('rejects malformed base64 and malformed json', async () => {
    await rejectsWith(decodePrivateTxLink('v1.!!!!'), 'malformed')
    await rejectsWith(decodePrivateTxLink('v1.aGVsbG8'), 'malformed')
    await rejectsWith(decodePrivateTxLink('{not json'), 'malformed')
    await rejectsWith(decodePrivateTxLink(await encodeRaw('just a string')), 'malformed')
  })

  it('maps oversized decompressed content to too-large', async () => {
    const encoded = await encodeRaw({ data: '0'.repeat(5_000_000) })
    await rejectsWith(decodePrivateTxLink(encoded), 'too-large')
  })

  it('rejects invalid fields', async () => {
    const base = makePayload()
    const cases: Array<(p: PrivateTxLinkPayload) => unknown> = [
      (p) => ({ ...p, tx: { ...p.tx, operation: 2 } }),
      (p) => ({ ...p, signatures: [{ signer: addr(), data: sig(64) }] }),
      (p) => ({ ...p, signatures: [{ signer: addr(), data: sig(66) }] }),
      (p) => ({ ...p, signatures: [{ signer: addr(), data: '0xzz' }] }),
      (p) => ({ ...p, signatures: [p.signatures[0], { ...p.signatures[0] }] }),
      (p) => ({
        ...p,
        signatures: [p.signatures[0], { signer: p.signatures[0].signer.toLowerCase(), data: sig() }],
      }),
      (p) => ({ ...p, chainId: '0x1' }),
      (p) => ({ ...p, chainId: 1 }),
      (p) => ({ ...p, safe: 'nope' }),
      (p) => ({ ...p, tx: { ...p.tx, to: '0x123' } }),
      (p) => ({ ...p, tx: { ...p.tx, gasToken: '' } }),
      (p) => ({ ...p, tx: { ...p.tx, data: '1234' } }),
      (p) => ({ ...p, tx: { ...p.tx, value: '-1' } }),
      (p) => ({ ...p, tx: { ...p.tx, value: 5 } }),
      (p) => ({ ...p, tx: { ...p.tx, baseGas: '1.5' } }),
      (p) => ({ ...p, tx: { ...p.tx, nonce: -1 } }),
      (p) => ({ ...p, tx: { ...p.tx, nonce: 1.5 } }),
      (p) => ({ ...p, tx: { ...p.tx, nonce: '3' } }),
      (p) => ({ ...p, v: 2 }),
      (p) => ({ ...p, safeVersion: 1 }),
      (p) => ({ ...p, signatures: 'x' }),
      (p) => ({ ...p, tx: null }),
    ]
    for (const mutate of cases) {
      await rejectsWith(decodePrivateTxLink(await encodeRaw(mutate(base))), 'invalid-fields')
    }
  })

  it('rejects non-0x (ICAP) addresses and duplicate signers across formats', async () => {
    const icap = 'XE7338O073KYGTWWZN0F2WZ0R8PX5ZPPZS'
    const base = makePayload()
    const cases: Array<(p: PrivateTxLinkPayload) => unknown> = [
      (p) => ({ ...p, safe: icap }),
      (p) => ({ ...p, tx: { ...p.tx, to: icap } }),
      (p) => ({ ...p, tx: { ...p.tx, gasToken: icap } }),
      (p) => ({ ...p, tx: { ...p.tx, refundReceiver: icap } }),
      (p) => ({ ...p, signatures: [{ signer: icap, data: sig() }] }),
      (p) => ({
        ...p,
        signatures: [
          { signer: '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed', data: sig() },
          { signer: 'XE7338O073KYGTWWZN0F2WZ0R8PX5ZPPZS', data: sig() },
        ],
      }),
    ]
    for (const mutate of cases) {
      await rejectsWith(decodePrivateTxLink(await encodeRaw(mutate(base))), 'invalid-fields')
    }
  })

  it('strips unknown keys at every level', async () => {
    const payload = makePayload()
    const dirty = {
      ...payload,
      extra: 'x',
      tx: { ...payload.tx, extra: 'x' },
      signatures: payload.signatures.map((s) => ({ ...s, extra: 'x' })),
    }
    expect(await decodePrivateTxLink(await encodeRaw(dirty))).toEqual(payload)
  })

  it('enforces bounds on numbers and version', async () => {
    const base = makePayload()
    const cases: Array<(p: PrivateTxLinkPayload) => unknown> = [
      (p) => ({ ...p, tx: { ...p.tx, nonce: Number.MAX_SAFE_INTEGER + 2 } }),
      (p) => ({ ...p, tx: { ...p.tx, value: '1'.repeat(79) } }),
      (p) => ({ ...p, tx: { ...p.tx, safeTxGas: '1'.repeat(79) } }),
      (p) => ({ ...p, tx: { ...p.tx, baseGas: '1'.repeat(79) } }),
      (p) => ({ ...p, tx: { ...p.tx, gasPrice: '1'.repeat(79) } }),
      (p) => ({ ...p, chainId: '1'.repeat(21) }),
      (p) => ({ ...p, safeVersion: '' }),
      (p) => ({ ...p, safeVersion: 'latest' }),
      (p) => ({ ...p, safeVersion: '1.3.0'.padEnd(500, 'x') }),
    ]
    for (const mutate of cases) {
      await rejectsWith(decodePrivateTxLink(await encodeRaw(mutate(base))), 'invalid-fields')
    }
    for (const safeVersion of ['1.3.0', '1.4.1', '1.3.0+L2']) {
      const ok = { ...base, safeVersion, tx: { ...base.tx, value: '1'.repeat(78) } }
      expect(await decodePrivateTxLink(await encodeRaw(ok))).toEqual(ok)
    }
  })

  it('rejects amounts above uint256 max', async () => {
    const base = makePayload()
    const tooBig = '9'.repeat(78)
    for (const field of ['value', 'safeTxGas', 'baseGas', 'gasPrice'] as const) {
      await rejectsWith(
        decodePrivateTxLink(await encodeRaw({ ...base, tx: { ...base.tx, [field]: tooBig } })),
        'invalid-fields',
      )
    }
    const overflow = { ...base, tx: { ...base.tx, value: (2n ** 256n).toString() } }
    await rejectsWith(decodePrivateTxLink(await encodeRaw(overflow)), 'invalid-fields')
    const max = { ...base, tx: { ...base.tx, value: (2n ** 256n - 1n).toString() } }
    expect(await decodePrivateTxLink(await encodeRaw(max))).toEqual(max)
  })

  it('accepts an empty signature list and 0x data', async () => {
    const payload = { ...makePayload(), signatures: [] }
    expect(await decodePrivateTxLink(await encodePrivateTxLink(payload))).toEqual(payload)
  })
})
