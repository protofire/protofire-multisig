import type { DecodedCall } from '../../types'
import { getMethodLabel } from '../methodLabel'

describe('getMethodLabel', () => {
  it.each<[DecodedCall, string]>([
    [{ kind: 'native-transfer' }, 'Native transfer'],
    [{ kind: 'call', method: 'approve', params: [], reencodeMatches: true }, 'approve'],
    [
      {
        kind: 'multisend',
        reencodeMatches: true,
        calls: [
          { to: '0x1', value: '0', operation: 0, decoded: { kind: 'native-transfer' } },
          { to: '0x2', value: '0', operation: 0, decoded: { kind: 'native-transfer' } },
        ],
      },
      'Batch of 2 actions',
    ],
    [{ kind: 'unknown', selector: '0x12345678' }, 'Unknown method 0x12345678'],
  ])('labels %o as %s', (decoded, label) => {
    expect(getMethodLabel(decoded)).toBe(label)
  })
})
