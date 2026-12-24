import { getAllowanceModuleDeployment } from '@safe-global/safe-modules-deployments'
import {
  getDeployedSpendingLimitModuleAddress,
  getDeployment,
  getLatestSpendingLimitAddress,
} from '../services/spendingLimitDeployments'

const V1_ADDRESS = '0x691f59471Bfd2B7d639DCF74671a2d648ED1E331'
const V010_ADDRESS = '0xCFbFaC74C26F8647cBDb8c5caf80BB5b32E43134'
const V011_ADDRESS = '0xAA46724893dedD72658219405185Fb0Fc91e091C'

// Ethereum: v0.1.0 + v1.0.0
const MAINNET = '1'
// Immutable zkEVM (Protofire): v0.1.1 + v1.0.0
const IMMUTABLE = '13371'
// Gnosis Chain: v0.1.0 + v0.1.1, no v1.0.0
const GNOSIS = '100'

describe('spendingLimitDeployments', () => {
  describe('safe-modules-deployments patch', () => {
    it.each([MAINNET, IMMUTABLE])('returns v1.0.0 as the latest deployment on chain %s', (chainId) => {
      const deployment = getAllowanceModuleDeployment({ network: chainId })

      expect(deployment?.version).toBe('1.0.0')
      expect(deployment?.networkAddresses[chainId]).toBe(V1_ADDRESS)
    })

    it('keeps the v0.1.1 address on Protofire chains', () => {
      const deployment = getAllowanceModuleDeployment({ network: IMMUTABLE, version: '0.1.1' })

      expect(deployment?.networkAddresses[IMMUTABLE]).toBe(V011_ADDRESS)
    })
  })

  describe('getLatestSpendingLimitAddress', () => {
    it('returns the v1.0.0 address on a v1.0.0 chain', () => {
      expect(getLatestSpendingLimitAddress(MAINNET, '1.3.0')).toBe(V1_ADDRESS)
      expect(getLatestSpendingLimitAddress(IMMUTABLE, '1.4.1')).toBe(V1_ADDRESS)
    })

    it('returns v1.0.0 for an L2 Safe version string', () => {
      expect(getLatestSpendingLimitAddress(IMMUTABLE, '1.3.0+L2')).toBe(V1_ADDRESS)
    })

    it('returns v1.0.0 for Safe 1.1.1, the minimum supported version', () => {
      expect(getLatestSpendingLimitAddress(MAINNET, '1.1.1')).toBe(V1_ADDRESS)
    })

    it('falls back to v0.1.x for a Safe older than 1.1.1', () => {
      expect(getLatestSpendingLimitAddress(MAINNET, '1.0.0')).toBe(V010_ADDRESS)
      expect(getLatestSpendingLimitAddress(IMMUTABLE, '1.0.0')).toBe(V011_ADDRESS)
    })

    it('returns v0.1.x on a chain without v1.0.0', () => {
      expect(getLatestSpendingLimitAddress(GNOSIS, '1.3.0')).toBe(V011_ADDRESS)
    })

    it('returns undefined on a chain without any deployment', () => {
      expect(getLatestSpendingLimitAddress('999999999', '1.3.0')).toBeUndefined()
    })
  })

  describe('getDeployment', () => {
    it('resolves a Safe with v0.1.0 enabled to v0.1.0', () => {
      const modules = [{ value: V010_ADDRESS }]

      expect(getDeployment(MAINNET, modules)?.version).toBe('0.1.0')
      expect(getDeployedSpendingLimitModuleAddress(MAINNET, modules)).toBe(V010_ADDRESS)
    })

    it('resolves a Safe with v0.1.1 enabled to v0.1.1', () => {
      const modules = [{ value: V011_ADDRESS }]

      expect(getDeployment(IMMUTABLE, modules)?.version).toBe('0.1.1')
      expect(getDeployedSpendingLimitModuleAddress(IMMUTABLE, modules)).toBe(V011_ADDRESS)
    })

    it('resolves a Safe with v1.0.0 enabled to v1.0.0', () => {
      const modules = [{ value: V1_ADDRESS.toLowerCase() }]

      expect(getDeployment(IMMUTABLE, modules)?.version).toBe('1.0.0')
      expect(getDeployedSpendingLimitModuleAddress(IMMUTABLE, modules)).toBe(V1_ADDRESS)
    })

    it('returns undefined when no allowance module is enabled', () => {
      expect(getDeployment(MAINNET, [{ value: '0x0000000000000000000000000000000000000001' }])).toBeUndefined()
      expect(getDeployment(MAINNET, [])).toBeUndefined()
    })
  })
})
