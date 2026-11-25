import { Wallet } from 'ethers'
import { evaluatePrivateTx, isLastMissingSigner, verifyImportedPayload, IMPORT_ERRORS } from '../evaluatePrivateTx'
import { buildPrivateTxData, buildSignedPayload, payloadToRecord } from '../../testing/signedPayload'

const OWNER_A = new Wallet('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
const OWNER_B = new Wallet('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d')
const STRANGER = new Wallet('0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a')
const SAFE = '0xA77DE01e157f9f57C7c4A326eeE9C4874D0598b6'

const safeInfo = (overrides: Partial<{ version: string | null; nonce: number; threshold: number }> = {}) => ({
  owners: [{ value: OWNER_A.address }, { value: OWNER_B.address }],
  threshold: 2,
  nonce: 3,
  version: '1.4.1+L2',
  ...overrides,
})

const payload = (signers: Wallet[], nonce = 3, safeVersion = '1.4.1') =>
  buildSignedPayload({ chainId: '1', safe: SAFE, safeVersion, tx: buildPrivateTxData({ nonce }), signers })

describe('evaluatePrivateTx', () => {
  it('counts only valid owner signatures towards the status', () => {
    const record = payloadToRecord(payload([OWNER_A, STRANGER]))

    const result = evaluatePrivateTx(record, safeInfo())

    expect(result.validSigners).toEqual([OWNER_A.address.toLowerCase()])
    expect(result.status).toBe('awaiting-signatures')
    expect(result.isVersionMismatch).toBe(false)
  })

  it('is ready when the threshold is reached at the current nonce', () => {
    expect(evaluatePrivateTx(payloadToRecord(payload([OWNER_A, OWNER_B])), safeInfo()).status).toBe('ready')
  })

  it('counts no signatures when the on-chain version differs from the record version', () => {
    const record = payloadToRecord(payload([OWNER_A, OWNER_B]))

    const result = evaluatePrivateTx(record, safeInfo({ version: '1.3.0' }))

    expect(result.isVersionMismatch).toBe(true)
    expect(result.validSigners).toEqual([])
    expect(result.status).toBe('awaiting-signatures')
  })
})

describe('isLastMissingSigner', () => {
  const evaluate = (signers: Wallet[], overrides: Parameters<typeof safeInfo>[0] = {}) =>
    evaluatePrivateTx(payloadToRecord(payload(signers)), safeInfo(overrides))

  it('is true for a signer whose signature is the only one missing at the current nonce', () => {
    expect(isLastMissingSigner(evaluate([OWNER_B]), 2, OWNER_A.address)).toBe(true)
  })

  it('is false when the signer has already signed', () => {
    expect(isLastMissingSigner(evaluate([OWNER_A]), 2, OWNER_A.address)).toBe(false)
  })

  it('is false when more than one signature is missing', () => {
    expect(isLastMissingSigner(evaluate([OWNER_B], { threshold: 3 }), 3, OWNER_A.address)).toBe(false)
  })

  it('is false when the transaction is already ready', () => {
    expect(isLastMissingSigner(evaluate([OWNER_A, OWNER_B]), 2, STRANGER.address)).toBe(false)
  })

  it('is false for a future nonce', () => {
    expect(isLastMissingSigner(evaluate([OWNER_B], { nonce: 2 }), 2, OWNER_A.address)).toBe(false)
  })

  it('is false without a signer', () => {
    expect(isLastMissingSigner(evaluate([OWNER_B]), 2, undefined)).toBe(false)
  })
})

describe('verifyImportedPayload', () => {
  it('builds a record with lowercase signers that keeps only valid owner signatures', () => {
    const signed = payload([OWNER_A, STRANGER])

    const result = verifyImportedPayload(signed, safeInfo())

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(Object.keys(result.record.signatures)).toEqual([OWNER_A.address.toLowerCase()])
    expect(result.record.safeVersion).toBe('1.4.1')
    expect(result.record.safeTxHash).toBe(payloadToRecord(signed).safeTxHash)
  })

  it('rejects a link without a valid owner signature', () => {
    expect(verifyImportedPayload(payload([STRANGER]), safeInfo())).toEqual({
      ok: false,
      error: IMPORT_ERRORS.noOwnerSignature,
    })
  })

  it('rejects a link whose Safe version differs from the on-chain version', () => {
    expect(verifyImportedPayload(payload([OWNER_A], 3, '1.3.0'), safeInfo())).toEqual({
      ok: false,
      error: IMPORT_ERRORS.versionMismatch,
    })
  })

  it('rejects Safes older than 1.3.0', () => {
    expect(verifyImportedPayload(payload([OWNER_A], 3, '1.1.1'), safeInfo({ version: '1.1.1' }))).toEqual({
      ok: false,
      error: IMPORT_ERRORS.unsupportedVersion,
    })
  })
})
