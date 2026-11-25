import { isPrivateTxId, toPrivateTxId } from '../privateTxId'

describe('private tx ids', () => {
  it('builds ids with the hash last', () => {
    expect(toPrivateTxId('0xSafe', '0xhash')).toBe('private_0xSafe_0xhash')
  })

  it('detects private ids', () => {
    expect(isPrivateTxId('private_0xabc_0xdef')).toBe(true)
    expect(isPrivateTxId('multisig_0xabc_0xdef')).toBe(false)
    expect(isPrivateTxId(undefined)).toBe(false)
  })
})
