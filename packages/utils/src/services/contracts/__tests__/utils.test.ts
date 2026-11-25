import { getSafeAbiVersion } from '../utils'

describe('getSafeAbiVersion', () => {
  it.each([
    ['728126428', '1.5.0', '1.4.1'],
    ['728126428', '1.5.0+L2', '1.4.1+L2'],
    ['2494104990', '1.5.0', '1.4.1'],
    ['2494104990', '1.5.0+L2', '1.4.1+L2'],
    ['728126428', '1.4.1', '1.4.1'],
    ['728126428', '1.3.0+L2', '1.3.0+L2'],
  ])('maps the Tron %s version %s to %s', (chainId, version, expected) => {
    expect(getSafeAbiVersion(version, chainId)).toBe(expected)
  })

  it.each([
    ['1', '1.5.0'],
    ['1', '1.5.0+L2'],
    [undefined, '1.5.0'],
  ])('keeps the version on chain %s', (chainId, version) => {
    expect(getSafeAbiVersion(version, chainId)).toBe(version)
  })

  it('keeps a missing version', () => {
    expect(getSafeAbiVersion(null, '728126428')).toBeNull()
  })
})
