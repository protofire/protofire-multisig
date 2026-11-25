import { decodeGzipBase64Url, encodeGzipBase64Url, FragmentCodecError } from '../fragmentCodec'

describe('fragmentCodec', () => {
  it('round trips JSON values', async () => {
    const value = { a: 1, b: ['x', 'y'], c: { d: null } }
    expect(await decodeGzipBase64Url(await encodeGzipBase64Url(value), 100_000)).toEqual(value)
  })

  it('produces a URL-safe string', async () => {
    const encoded = await encodeGzipBase64Url({ data: '0xfbff'.repeat(500) })
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/)
  })

  it('rejects input longer than maxLength as too-large', async () => {
    await expect(decodeGzipBase64Url('a'.repeat(11), 10)).rejects.toMatchObject({ reason: 'too-large' })
  })

  it('rejects invalid base64 as malformed', async () => {
    await expect(decodeGzipBase64Url('!!!!', 1000)).rejects.toBeInstanceOf(FragmentCodecError)
    await expect(decodeGzipBase64Url('!!!!', 1000)).rejects.toMatchObject({ reason: 'malformed' })
  })

  it('rejects non-gzip bytes as malformed', async () => {
    await expect(decodeGzipBase64Url('aGVsbG8', 1000)).rejects.toMatchObject({ reason: 'malformed' })
  })

  it('rejects gzip bombs whose decompressed size is too large', async () => {
    const encoded = await encodeGzipBase64Url({ data: '0'.repeat(2_000_000) })
    expect(encoded.length).toBeLessThan(10_000)
    await expect(decodeGzipBase64Url(encoded, 10_000)).rejects.toMatchObject({ reason: 'too-large' })
  })
})
