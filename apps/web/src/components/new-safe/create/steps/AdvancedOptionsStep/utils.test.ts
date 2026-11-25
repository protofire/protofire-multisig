import { chainBuilder } from '@/tests/builders/chains'
import { getCreationSafeVersions } from './utils'

describe('getCreationSafeVersions', () => {
  it.each([
    ['1.5.0', ['1.5.0', '1.4.1', '1.3.0']],
    ['1.4.1', ['1.4.1', '1.3.0']],
    ['1.3.0', ['1.3.0']],
  ])('offers versions up to the recommended %s', (recommendedMasterCopyVersion, expected) => {
    const chain = chainBuilder().with({ chainId: '1', recommendedMasterCopyVersion }).build()

    expect(getCreationSafeVersions(chain)).toEqual(expected)
  })

  it('offers only 1.4.1 on Tron', () => {
    const chain = chainBuilder().with({ chainId: '728126428', recommendedMasterCopyVersion: '1.5.0' }).build()

    expect(getCreationSafeVersions(chain)).toEqual(['1.4.1'])
  })

  it('offers all versions up to the recommended one on a chain missing from safe-deployments', () => {
    const chain = chainBuilder().with({ chainId: '123456789', recommendedMasterCopyVersion: '1.4.1' }).build()

    expect(getCreationSafeVersions(chain)).toEqual(['1.4.1', '1.3.0'])
  })
})
