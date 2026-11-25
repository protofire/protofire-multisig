import type { DecodedCall } from '../types'

export const getMethodLabel = (decoded: DecodedCall): string => {
  switch (decoded.kind) {
    case 'native-transfer':
      return 'Native transfer'
    case 'call':
      return decoded.method
    case 'multisend':
      return `Batch of ${decoded.calls.length} actions`
    case 'unknown':
      return `Unknown method ${decoded.selector}`
  }
}
