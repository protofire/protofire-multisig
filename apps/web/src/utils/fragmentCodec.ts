export type FragmentCodecErrorReason = 'malformed' | 'too-large'

export class FragmentCodecError extends Error {
  public readonly reason: FragmentCodecErrorReason

  constructor(reason: FragmentCodecErrorReason) {
    super(`Failed to decode fragment: ${reason}`)
    this.reason = reason
  }
}

export const MAX_DECOMPRESSION_RATIO = 5

const bytesToBase64Url = (bytes: Uint8Array): string => {
  let binary = ''
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const base64UrlToBytes = (b64url: string): Uint8Array => {
  if (!/^[A-Za-z0-9_-]*$/.test(b64url)) throw new FragmentCodecError('malformed')
  const base64 = b64url.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

const gunzipBounded = async (gz: Uint8Array, maxBytes: number): Promise<string> => {
  const reader = new Blob([gz as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > maxBytes) {
      await reader.cancel()
      throw new FragmentCodecError('too-large')
    }
    chunks.push(value)
  }
  return new TextDecoder().decode(await new Blob(chunks as BlobPart[]).arrayBuffer())
}

export const encodeGzipBase64Url = async (value: unknown): Promise<string> => {
  const json = new TextEncoder().encode(JSON.stringify(value))
  const gz = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
  return bytesToBase64Url(new Uint8Array(gz))
}

export const decodeGzipBase64Url = async (encoded: string, maxLength: number): Promise<unknown> => {
  if (encoded.length > maxLength) throw new FragmentCodecError('too-large')

  try {
    const json = await gunzipBounded(base64UrlToBytes(encoded), maxLength * MAX_DECOMPRESSION_RATIO)
    return JSON.parse(json)
  } catch (error) {
    throw error instanceof FragmentCodecError ? error : new FragmentCodecError('malformed')
  }
}
