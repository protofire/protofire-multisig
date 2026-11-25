import { TypedDataEncoder, Wallet, concat, getAddress, getBytes, hexlify } from 'ethers'
import { getEip712TxTypes } from '@safe-global/protocol-kit'
import type { PrivateTxLinkPayload, PrivateSafeTxData } from '../../types'
import { computeSafeTxHash, recoverSafeSigner, verifyPrivateTx } from '../verifyPrivateTx'

const OWNER_A = new Wallet('0x1111111111111111111111111111111111111111111111111111111111111111')
const OWNER_B = new Wallet('0x2222222222222222222222222222222222222222222222222222222222222222')
const STRANGER = new Wallet('0x3333333333333333333333333333333333333333333333333333333333333333')

const SAFE_ADDRESS = getAddress('0x5afe3855358e112b5647b952709e6165e1c1eeee')
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

const makeTx = (overrides: Partial<PrivateSafeTxData> = {}): PrivateSafeTxData => ({
  to: getAddress('0x8a8d0f2d5e7a1e3b7c5b5d6b8f2d5d6b8f2d5d6b'),
  value: '1000000000000000000',
  data: '0x',
  operation: 0,
  safeTxGas: '0',
  baseGas: '0',
  gasPrice: '0',
  gasToken: ZERO_ADDRESS,
  refundReceiver: ZERO_ADDRESS,
  nonce: 5,
  ...overrides,
})

const makePayload = (overrides: Partial<PrivateTxLinkPayload> = {}): PrivateTxLinkPayload => ({
  v: 1,
  chainId: '1',
  safe: SAFE_ADDRESS,
  safeVersion: '1.3.0',
  tx: makeTx(),
  signatures: [],
  ...overrides,
})

const signTypedSafeTx = (wallet: Wallet, payload: PrivateTxLinkPayload): Promise<string> =>
  wallet.signTypedData(
    { chainId: Number(payload.chainId), verifyingContract: payload.safe },
    { SafeTx: getEip712TxTypes(payload.safeVersion).SafeTx },
    payload.tx,
  )

const withV = (signature: string, v: number): string => {
  const bytes = getBytes(signature)
  return hexlify(concat([bytes.slice(0, 64), new Uint8Array([v])]))
}

const signEthSign = async (wallet: Wallet, safeTxHash: string): Promise<string> => {
  const signature = await wallet.signMessage(getBytes(safeTxHash))
  return withV(signature, getBytes(signature)[64] + 4)
}

const OWNERS = [OWNER_A.address, OWNER_B.address]

describe('computeSafeTxHash', () => {
  it('returns the lowercase EIP-712 SafeTx hash', () => {
    const payload = makePayload()
    const hash = computeSafeTxHash(payload)

    const expected = TypedDataEncoder.hash(
      { chainId: 1, verifyingContract: SAFE_ADDRESS },
      { SafeTx: getEip712TxTypes('1.3.0').SafeTx },
      payload.tx,
    )

    expect(hash).toMatch(/^0x[0-9a-f]{64}$/)
    expect(hash).toBe(expected.toLowerCase())
  })

  it('changes when any tx field changes', () => {
    const payload = makePayload()
    expect(computeSafeTxHash({ ...payload, tx: makeTx({ nonce: 6 }) })).not.toBe(computeSafeTxHash(payload))
    expect(computeSafeTxHash({ ...payload, chainId: '137' })).not.toBe(computeSafeTxHash(payload))
  })
})

describe('recoverSafeSigner', () => {
  it('recovers an EIP-712 signer', async () => {
    const payload = makePayload()
    const signature = await signTypedSafeTx(OWNER_A, payload)

    expect(recoverSafeSigner(computeSafeTxHash(payload), signature)).toBe(OWNER_A.address)
  })

  it('recovers an eth_sign signer with v + 4', async () => {
    const payload = makePayload()
    const safeTxHash = computeSafeTxHash(payload)
    const signature = await signEthSign(OWNER_B, safeTxHash)

    expect(recoverSafeSigner(safeTxHash, signature)).toBe(OWNER_B.address)
  })

  it.each([0, 1, 29, 33])('returns undefined for v = %i', async (v) => {
    const payload = makePayload()
    const signature = await signTypedSafeTx(OWNER_A, payload)

    expect(recoverSafeSigner(computeSafeTxHash(payload), withV(signature, v))).toBeUndefined()
  })

  it('returns undefined for malformed signatures', () => {
    const safeTxHash = computeSafeTxHash(makePayload())

    expect(recoverSafeSigner(safeTxHash, '0x1234')).toBeUndefined()
    expect(recoverSafeSigner(safeTxHash, 'not-hex')).toBeUndefined()
    expect(recoverSafeSigner(safeTxHash, `0x${'00'.repeat(64)}1b`)).toBeUndefined()
  })
})

describe('verifyPrivateTx', () => {
  it('accepts an EIP-712 owner signature', async () => {
    const payload = makePayload()
    const data = await signTypedSafeTx(OWNER_A, payload)

    const result = verifyPrivateTx({
      payload: { ...payload, signatures: [{ signer: OWNER_A.address, data }] },
      owners: OWNERS,
      onChainNonce: 5,
    })

    expect(result.safeTxHash).toBe(computeSafeTxHash(payload))
    expect(result.signatureChecks).toEqual([{ signer: OWNER_A.address, valid: true }])
    expect(result.validSigners).toEqual([OWNER_A.address.toLowerCase()])
    expect(result.hasOwnerSignature).toBe(true)
  })

  it('accepts an eth_sign owner signature with v + 4', async () => {
    const payload = makePayload()
    const data = await signEthSign(OWNER_B, computeSafeTxHash(payload))

    const result = verifyPrivateTx({
      payload: { ...payload, signatures: [{ signer: OWNER_B.address, data }] },
      owners: OWNERS,
      onChainNonce: 5,
    })

    expect(result.signatureChecks).toEqual([{ signer: OWNER_B.address, valid: true }])
    expect(result.validSigners).toEqual([OWNER_B.address.toLowerCase()])
  })

  it('rejects a valid signature from a non-owner', async () => {
    const payload = makePayload()
    const data = await signTypedSafeTx(STRANGER, payload)

    const result = verifyPrivateTx({
      payload: { ...payload, signatures: [{ signer: STRANGER.address, data }] },
      owners: OWNERS,
      onChainNonce: 5,
    })

    expect(result.signatureChecks).toEqual([{ signer: STRANGER.address, valid: false, reason: 'not-owner' }])
    expect(result.validSigners).toEqual([])
    expect(result.hasOwnerSignature).toBe(false)
  })

  it('rejects an old signature after tx.value was changed', async () => {
    const payload = makePayload()
    const data = await signTypedSafeTx(OWNER_A, payload)

    const result = verifyPrivateTx({
      payload: { ...payload, tx: makeTx({ value: '999' }), signatures: [{ signer: OWNER_A.address, data }] },
      owners: OWNERS,
      onChainNonce: 5,
    })

    expect(result.signatureChecks).toEqual([{ signer: OWNER_A.address, valid: false, reason: 'bad-signature' }])
    expect(result.validSigners).toEqual([])
    expect(result.hasOwnerSignature).toBe(false)
  })

  it.each([0, 1])('rejects v = %i as unsupported-type', async (v) => {
    const payload = makePayload()
    const data = withV(await signTypedSafeTx(OWNER_A, payload), v)

    const result = verifyPrivateTx({
      payload: { ...payload, signatures: [{ signer: OWNER_A.address, data }] },
      owners: OWNERS,
      onChainNonce: 5,
    })

    expect(result.signatureChecks).toEqual([{ signer: OWNER_A.address, valid: false, reason: 'unsupported-type' }])
    expect(result.hasOwnerSignature).toBe(false)
  })

  it('rejects other v values as bad-signature', async () => {
    const payload = makePayload()
    const data = withV(await signTypedSafeTx(OWNER_A, payload), 29)

    const result = verifyPrivateTx({
      payload: { ...payload, signatures: [{ signer: OWNER_A.address, data }] },
      owners: OWNERS,
      onChainNonce: 5,
    })

    expect(result.signatureChecks).toEqual([{ signer: OWNER_A.address, valid: false, reason: 'bad-signature' }])
  })

  it('rejects a signature whose claimed signer differs from the recovered one', async () => {
    const payload = makePayload()
    const data = await signTypedSafeTx(OWNER_A, payload)

    const result = verifyPrivateTx({
      payload: { ...payload, signatures: [{ signer: OWNER_B.address, data }] },
      owners: OWNERS,
      onChainNonce: 5,
    })

    expect(result.signatureChecks).toEqual([{ signer: OWNER_B.address, valid: false, reason: 'bad-signature' }])
    expect(result.validSigners).toEqual([])
  })

  it('rejects malformed signature bytes without throwing', () => {
    const payload = makePayload({ signatures: [{ signer: OWNER_A.address, data: '0xdeadbeef' }] })

    const result = verifyPrivateTx({ payload, owners: OWNERS, onChainNonce: 5 })

    expect(result.signatureChecks).toEqual([{ signer: OWNER_A.address, valid: false, reason: 'bad-signature' }])
  })

  it('compares signers and owners case-insensitively and counts each owner once', async () => {
    const payload = makePayload()
    const data = await signTypedSafeTx(OWNER_A, payload)
    const ethSignData = await signEthSign(OWNER_A, computeSafeTxHash(payload))

    const result = verifyPrivateTx({
      payload: {
        ...payload,
        signatures: [
          { signer: OWNER_A.address.toLowerCase(), data },
          { signer: OWNER_A.address, data: ethSignData },
        ],
      },
      owners: OWNERS.map((owner) => owner.toUpperCase().replace('0X', '0x')),
      onChainNonce: 5,
    })

    expect(result.signatureChecks.every((check) => check.valid)).toBe(true)
    expect(result.validSigners).toEqual([OWNER_A.address.toLowerCase()])
    expect(result.hasOwnerSignature).toBe(true)
  })

  it('collects every valid owner and ignores invalid ones', async () => {
    const payload = makePayload()
    const [sigA, sigB, sigStranger] = await Promise.all([
      signTypedSafeTx(OWNER_A, payload),
      signTypedSafeTx(OWNER_B, payload),
      signTypedSafeTx(STRANGER, payload),
    ])

    const result = verifyPrivateTx({
      payload: {
        ...payload,
        signatures: [
          { signer: OWNER_A.address, data: sigA },
          { signer: STRANGER.address, data: sigStranger },
          { signer: OWNER_B.address, data: sigB },
        ],
      },
      owners: OWNERS,
      onChainNonce: 5,
    })

    expect(result.validSigners).toEqual([OWNER_A.address.toLowerCase(), OWNER_B.address.toLowerCase()])
  })

  it.each([
    [5, 'current'],
    [7, 'future'],
    [4, 'outdated'],
  ] as const)('reports nonce %i against on-chain nonce 5 as %s', (nonce, expected) => {
    const result = verifyPrivateTx({ payload: makePayload({ tx: makeTx({ nonce }) }), owners: OWNERS, onChainNonce: 5 })

    expect(result.nonceStatus).toBe(expected)
  })

  it('uses the pre-1.3.0 domain without chainId', async () => {
    const payload = makePayload({ safeVersion: '1.1.1' })
    const data = await OWNER_A.signTypedData(
      { verifyingContract: payload.safe },
      { SafeTx: getEip712TxTypes(payload.safeVersion).SafeTx },
      payload.tx,
    )

    const result = verifyPrivateTx({
      payload: { ...payload, signatures: [{ signer: OWNER_A.address, data }] },
      owners: OWNERS,
      onChainNonce: 5,
    })

    expect(result.validSigners).toEqual([OWNER_A.address.toLowerCase()])
  })
})
