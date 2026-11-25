import { FEATURES, getLatestSafeVersion, hasFeature } from '../chains'

describe('chains', () => {
  describe('hasFeature with FEATURES.HEDERA', () => {
    it('should return true when the chain config lists HEDERA', () => {
      expect(hasFeature({ features: ['HEDERA'] }, FEATURES.HEDERA)).toBe(true)
    })

    it('should return false when the chain config does not list HEDERA', () => {
      expect(hasFeature({ features: ['ERC721'] }, FEATURES.HEDERA)).toBe(false)
    })
  })

  describe('getLatestSafeVersion', () => {
    it.each(['728126428', '2494104990'])('keeps Tron %s on 1.4.1 even when 1.5.0 is recommended', (chainId) => {
      expect(getLatestSafeVersion({ chainId, recommendedMasterCopyVersion: '1.5.0' })).toBe('1.4.1')
    })

    it('uses 1.5.0 on chains where it is deployed', () => {
      expect(getLatestSafeVersion({ chainId: '11155111', recommendedMasterCopyVersion: '1.5.0' })).toBe('1.5.0')
    })

    it('caps the recommended version at the latest version deployed on the chain', () => {
      expect(getLatestSafeVersion({ chainId: '11155111', recommendedMasterCopyVersion: '1.4.1' })).toBe('1.4.1')
    })
  })
})
