import { privateSafeKey } from '../safeKey'

describe('privateSafeKey', () => {
  it('is case-insensitive for the address', () => {
    const lower = '0x' + 'ab'.repeat(20)
    const upper = '0x' + 'AB'.repeat(20)
    expect(privateSafeKey('1', lower)).toBe(privateSafeKey('1', upper))
  })
})
