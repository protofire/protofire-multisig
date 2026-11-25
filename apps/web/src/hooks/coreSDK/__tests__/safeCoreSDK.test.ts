import { ImplementationVersionState } from '@safe-global/store/gateway/types'
import { Gnosis_safe__factory } from '@safe-global/utils/types/contracts'
import { JsonRpcProvider, toBeHex } from 'ethers'
import Safe, { getSafeContract, getSafeProxyFactoryContract } from '@safe-global/protocol-kit'
import { initSafeSDK } from '../safeCoreSDK'
import { isValidSafeVersion } from '@safe-global/utils/services/contracts/utils'
import * as contractNetworks from '@safe-global/utils/hooks/coreSDK/contractNetworks'
import { getSafeL2SingletonDeployments, getSafeSingletonDeployments } from '@safe-global/safe-deployments'
import {
  getL2MasterCopyVersionByCodeHash,
  isL2MasterCopyCodeHash,
} from '@safe-global/utils/services/contracts/deployments'

jest.mock('@safe-global/utils/services/contracts/deployments', () => {
  const actual = jest.requireActual('@safe-global/utils/services/contracts/deployments')
  return {
    __esModule: true,
    ...actual,
    isL2MasterCopyCodeHash: jest.fn(actual.isL2MasterCopyCodeHash),
    getL2MasterCopyVersionByCodeHash: jest.fn(actual.getL2MasterCopyVersionByCodeHash),
  }
})

jest.mock('@/services/contracts/safeContracts', () => {
  return {
    __esModule: true,
    ...jest.requireActual('@/services/contracts/safeContracts'),
  }
})

jest.mock('@safe-global/utils/types/contracts', () => {
  return {
    __esModule: true,
    ...jest.requireActual('@safe-global/utils/types/contracts'),
  }
})

jest.mock('@safe-global/protocol-kit', () => {
  return {
    ...jest.requireActual('@safe-global/protocol-kit'),
    __esModule: true,
    default: {
      init: jest.fn(),
    },
    getSafeContract: jest.fn(),
    getSafeProxyFactoryContract: jest.fn(),
  }
})

jest.mock('@safe-global/utils/types/contracts', () => {
  return {
    ...jest.requireActual('@safe-global/utils/types/contracts'),
    _esModule: true,
    Gnosis_safe__factory: {
      connect: jest.fn().mockReturnValue({ VERSION: jest.fn() }),
    },
  }
})

describe('safeCoreSDK', () => {
  describe('isValidSafeVersion', () => {
    it('should return true for valid versions', () => {
      expect(isValidSafeVersion('1.3.0')).toBe(true)

      expect(isValidSafeVersion('1.2.0')).toBe(true)

      expect(isValidSafeVersion('1.1.1')).toBe(true)

      expect(isValidSafeVersion('1.3.0+L2')).toBe(true)
    })
    it('should return false for invalid versions', () => {
      expect(isValidSafeVersion('1.3.1')).toBe(false)

      expect(isValidSafeVersion('1.4.0')).toBe(false)

      expect(isValidSafeVersion('1.0.0')).toBe(true)

      expect(isValidSafeVersion('0.0.1')).toBe(false)

      expect(isValidSafeVersion('')).toBe(false)

      expect(isValidSafeVersion()).toBe(false)
    })
  })

  describe('initSafeSDK', () => {
    const MAINNET_MASTER_COPY = '0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552' // L1
    const POLYGON_MASTER_COPY = '0x3E5c63644E683549055b9Be8653de26E0B4CD36E' // L2

    ;(getSafeProxyFactoryContract as jest.Mock).mockImplementation(async () => {
      return await Promise.resolve({
        getAddress: jest.fn(),
        proxyCreationCode: jest.fn(),
        createProxy: jest.fn(),
        encode: jest.fn(),
        estimateGas: jest.fn(),
      })
    })
    ;(getSafeContract as jest.Mock).mockImplementation(async () => {
      return await Promise.resolve({
        setup: jest.fn(),
        getVersion: jest.fn(),
        getAddress: jest.fn(),
        getNonce: jest.fn(),
        getThreshold: jest.fn(),
        getOwners: jest.fn(),
        isOwner: jest.fn(),
        getTransactionHash: jest.fn(),
        approvedHashes: jest.fn(),
        approveHash: jest.fn(),
        getModules: jest.fn(),
        isModuleEnabled: jest.fn(),
        isValidTransaction: jest.fn(),
        execTransaction: jest.fn(),
        encode: jest.fn(),
        estimateGas: jest.fn(),
      })
    })

    describe('Supported contracts', () => {
      it.each([
        ['Tron', '728126428', '1.4.1', false],
        ['Ethereum', '1', '1.5.0', true],
      ])('%s keeps the correct SDK version for registry selection', async (_, chainId, expectedVersion, isL1) => {
        jest.clearAllMocks()
        const canonicalNetworks = jest.spyOn(contractNetworks, 'getCanonicalMultiSendContractNetworks')
        const mockProvider = new JsonRpcProvider()
        const version = jest.mocked(Gnosis_safe__factory.connect(MAINNET_MASTER_COPY, mockProvider).VERSION)
        version.mockResolvedValueOnce('1.5.0')
        mockProvider.getNetwork = jest.fn().mockReturnValue({ chainId: BigInt(chainId) })

        await initSafeSDK({
          provider: mockProvider,
          chainId,
          address: toBeHex('0x1', 20),
          version: null,
          implementation: MAINNET_MASTER_COPY,
          implementationVersionState: ImplementationVersionState.UP_TO_DATE,
        })

        expect(version).toHaveBeenCalled()
        expect(canonicalNetworks).toHaveBeenCalledWith(expect.objectContaining({ safeVersion: expectedVersion }))
        expect(Safe.init).toHaveBeenCalledWith({
          isL1SafeSingleton: isL1,
          provider: expect.anything(),
          safeAddress: expect.anything(),
        })
        canonicalNetworks.mockRestore()
      })

      it('should return an SDK instance', async () => {
        const chainId = '1'
        const version = '1.3.0'

        const mockProvider = new JsonRpcProvider()
        mockProvider.getNetwork = jest.fn().mockReturnValue({ chainId: BigInt(chainId) })

        await initSafeSDK({
          provider: mockProvider,
          chainId,
          address: toBeHex('0x1', 20),
          version,
          implementation: MAINNET_MASTER_COPY,
          implementationVersionState: ImplementationVersionState.UP_TO_DATE,
        })

        expect(Safe.init).toHaveBeenCalled()
      })

      it('should return an L1 SDK instance for mainnet', async () => {
        const chainId = '1'
        const version = '1.3.0'

        const mockProvider = new JsonRpcProvider()
        mockProvider.getNetwork = jest.fn().mockReturnValue({ chainId: BigInt(chainId) })

        await initSafeSDK({
          provider: mockProvider,
          chainId,
          address: toBeHex('0x1', 20),
          version,
          implementation: MAINNET_MASTER_COPY,
          implementationVersionState: ImplementationVersionState.UP_TO_DATE,
        })

        expect(Safe.init).toHaveBeenCalledWith({
          isL1SafeSingleton: true,
          provider: expect.anything(),
          safeAddress: expect.anything(),
        })
      })

      it('should return an L2 SDK instance for L2 chain', async () => {
        const chainId = '137' // Polygon
        const version = '1.3.0'

        const mockProvider = new JsonRpcProvider()
        mockProvider.getNetwork = jest.fn().mockReturnValue({ chainId: BigInt(chainId) })

        await initSafeSDK({
          provider: mockProvider,
          chainId,
          address: toBeHex('0x1', 20),
          version: `${version}+L2`,
          implementation: POLYGON_MASTER_COPY,
          implementationVersionState: ImplementationVersionState.UP_TO_DATE,
        })

        expect(Safe.init).toHaveBeenCalledWith({
          isL1SafeSingleton: false,
          provider: expect.anything(),
          safeAddress: expect.anything(),
        })
      })

      it('should return an L1 SDK instance for legacy Safes, regardless of chain', async () => {
        const chainId = '137' // Polygon
        const version = '1.0.0'

        const mockProvider = new JsonRpcProvider()
        mockProvider.getNetwork = jest.fn().mockReturnValue({ chainId: BigInt(chainId) })

        await initSafeSDK({
          provider: mockProvider,
          chainId,
          address: toBeHex('0x1', 20),
          version,
          implementation: POLYGON_MASTER_COPY,
          implementationVersionState: ImplementationVersionState.OUTDATED,
        })

        expect(Safe.init).toHaveBeenCalledWith({
          isL1SafeSingleton: true,
          provider: expect.anything(),
          safeAddress: expect.anything(),
        })
      })

      it('should return an L1 SDK instance for a canonical mastercopy on optimism', async () => {
        const chainId = '10' // Optimism mainnet
        const version = '1.3.0'

        const mockProvider = new JsonRpcProvider()
        mockProvider.getNetwork = jest.fn().mockReturnValue({ chainId: BigInt(chainId) })

        await initSafeSDK({
          provider: mockProvider,
          chainId,
          address: toBeHex('0x1', 20),
          version,
          implementation: MAINNET_MASTER_COPY,
          implementationVersionState: ImplementationVersionState.UNKNOWN,
        })

        expect(Safe.init).toHaveBeenCalledWith({
          isL1SafeSingleton: true,
          provider: expect.anything(),
          safeAddress: expect.anything(),
        })
      })
    })

    describe('Unsupported contracts', () => {
      // Note: backend returns a null version for unsupported contracts
      it('should retrieve the Safe version from the contract if not provided', async () => {
        const chainId = '1'

        const mockProvider = new JsonRpcProvider()
        mockProvider.getNetwork = jest.fn().mockReturnValue({ chainId: BigInt(chainId) })

        await initSafeSDK({
          provider: mockProvider,
          chainId: '1',
          address: toBeHex('0x1', 20),
          version: null, // Indexer returns null if unsupported contract version
          implementation: MAINNET_MASTER_COPY,
          implementationVersionState: ImplementationVersionState.UNKNOWN,
        })

        expect(Gnosis_safe__factory.connect(MAINNET_MASTER_COPY, mockProvider).VERSION).toHaveBeenCalled()
      })

      it('should return an L1 SDK instance for L1 contracts not deployed on mainnet', async () => {
        const chainId = '137' // Polygon

        const mockProvider = new JsonRpcProvider()
        mockProvider.getNetwork = jest.fn().mockReturnValue({ chainId: BigInt(chainId) })

        await initSafeSDK({
          provider: mockProvider,
          chainId,
          address: toBeHex('0x1', 20),
          version: null,
          implementation: MAINNET_MASTER_COPY,
          implementationVersionState: ImplementationVersionState.UNKNOWN,
        })

        expect(Safe.init).toHaveBeenCalledWith({
          isL1SafeSingleton: true,
          provider: expect.anything(),
          safeAddress: expect.anything(),
        })
      })

      it('should return undefined for unsupported mastercopies', async () => {
        const chainId = '1'

        const mockProvider = new JsonRpcProvider()
        mockProvider.getNetwork = jest.fn().mockReturnValue({ chainId: BigInt(chainId) })

        const sdk = await initSafeSDK({
          provider: mockProvider,
          chainId,
          address: MAINNET_MASTER_COPY,
          version: null,
          implementation: '0xinvalid',
          implementationVersionState: ImplementationVersionState.UNKNOWN,
        })

        expect(sdk).toBeUndefined()
      })
    })

    describe('Chain-agnostic resolution', () => {
      const TRON = '728126428'
      const SHASTA = '2494104990'
      const EIP155_ONLY = '28'
      const UNREGISTERED = '987654321'
      const UNKNOWN_MASTER_COPY = '0x1111111111111111111111111111111111111111'
      const NON_SAFE_CODE = '0x6080604052'

      const registryAddress = (version: string, chainId: string, isL2: boolean) => {
        const getter = isL2 ? getSafeL2SingletonDeployments : getSafeSingletonDeployments
        const addresses = getter({ version, network: chainId })?.networkAddresses[chainId]
        return Array.isArray(addresses) ? addresses[0] : addresses
      }
      const canonicalAddress = (version: string, isL2: boolean) => {
        const getter = isL2 ? getSafeL2SingletonDeployments : getSafeSingletonDeployments
        return getter({ version })?.deployments.canonical?.address
      }

      const init = async ({
        chainId,
        version,
        implementation,
        implementationVersionState,
        isL2Chain,
      }: {
        chainId: string
        version: string
        implementation: string
        implementationVersionState: ImplementationVersionState
        isL2Chain: boolean
      }) => {
        const mockProvider = new JsonRpcProvider()
        mockProvider.getNetwork = jest.fn().mockReturnValue({ chainId: BigInt(chainId) })
        const getCode = jest.fn().mockResolvedValue(NON_SAFE_CODE)
        mockProvider.getCode = getCode

        const sdk = await initSafeSDK({
          provider: mockProvider,
          chainId,
          address: toBeHex('0x1', 20),
          version,
          implementation,
          implementationVersionState,
          isL2Chain,
        })

        return { sdk, getCode }
      }

      const initArgs = () => jest.mocked(Safe.init).mock.calls[0]?.[0]

      beforeEach(() => {
        jest.clearAllMocks()
        jest.mocked(Safe.init).mockResolvedValue({} as Safe)
      })

      describe.each([
        ['Tron', TRON],
        ['Shasta', SHASTA],
      ])('%s', (_, chainId) => {
        describe.each([true, false])('isL2Chain=%s', (isL2Chain) => {
          it.each([
            ['L1', false],
            ['L2', true],
          ])('uses the protocol-kit registry for the %s registry mastercopy', async (__, isL2) => {
            const { sdk } = await init({
              chainId,
              version: isL2 ? '1.5.0+L2' : '1.5.0',
              implementation: registryAddress('1.4.1', chainId, isL2)!,
              implementationVersionState: ImplementationVersionState.UP_TO_DATE,
              isL2Chain,
            })

            expect(sdk).toBeDefined()
            expect(initArgs()).not.toHaveProperty('contractNetworks')
          })

          it('rejects the canonical mastercopy that is not deployed on Tron', async () => {
            const { sdk, getCode } = await init({
              chainId,
              version: '1.5.0',
              implementation: canonicalAddress('1.4.1', isL2Chain)!,
              implementationVersionState: ImplementationVersionState.UNKNOWN,
              isL2Chain,
            })

            expect(getCode).toHaveBeenCalled()
            expect(sdk).toBeUndefined()
            expect(Safe.init).not.toHaveBeenCalled()
          })

          it('rejects an unknown mastercopy', async () => {
            const { sdk, getCode } = await init({
              chainId,
              version: '1.5.0',
              implementation: UNKNOWN_MASTER_COPY,
              implementationVersionState: ImplementationVersionState.UNKNOWN,
              isL2Chain,
            })

            expect(getCode).toHaveBeenCalled()
            expect(sdk).toBeUndefined()
          })
        })
      })

      describe.each([true, false])('eip155-only 1.3.0 chain, isL2Chain=%s', (isL2Chain) => {
        it('uses the protocol-kit registry for the registry mastercopy', async () => {
          const { sdk } = await init({
            chainId: EIP155_ONLY,
            version: '1.3.0',
            implementation: registryAddress('1.3.0', EIP155_ONLY, false)!,
            implementationVersionState: ImplementationVersionState.UP_TO_DATE,
            isL2Chain,
          })

          expect(sdk).toBeDefined()
          expect(initArgs()).not.toHaveProperty('contractNetworks')
        })

        it.each([
          ['canonical', canonicalAddress('1.3.0', false)!],
          ['unknown', UNKNOWN_MASTER_COPY],
        ])('checks the bytecode of the %s mastercopy', async (_, implementation) => {
          const { sdk, getCode } = await init({
            chainId: EIP155_ONLY,
            version: '1.3.0',
            implementation,
            implementationVersionState: ImplementationVersionState.UNKNOWN,
            isL2Chain,
          })

          expect(getCode).toHaveBeenCalledWith(implementation)
          expect(sdk).toBeUndefined()
        })
      })

      describe.each([
        ['eip155-only chain', EIP155_ONLY],
        ['unregistered chain', UNREGISTERED],
      ])('1.5.0 on %s', (_, chainId) => {
        describe.each([true, false])('isL2Chain=%s', (isL2Chain) => {
          it.each([
            ['L1', false],
            ['L2', true],
          ])(
            'resolves the canonical addresses for the %s canonical mastercopy without a bytecode check',
            async (__, isL2) => {
              const implementation = canonicalAddress('1.5.0', isL2)!
              const { sdk, getCode } = await init({
                chainId,
                version: isL2 ? '1.5.0+L2' : '1.5.0',
                implementation,
                implementationVersionState: ImplementationVersionState.UNKNOWN,
                isL2Chain,
              })

              expect(sdk).toBeDefined()
              expect(getCode).not.toHaveBeenCalled()
              expect(initArgs()).toEqual(
                expect.objectContaining({
                  isL1SafeSingleton: !isL2,
                  contractNetworks: {
                    [chainId]: expect.objectContaining({ safeSingletonAddress: implementation }),
                  },
                }),
              )
            },
          )

          it('rejects an unknown mastercopy', async () => {
            const { sdk, getCode } = await init({
              chainId,
              version: '1.5.0',
              implementation: UNKNOWN_MASTER_COPY,
              implementationVersionState: ImplementationVersionState.UNKNOWN,
              isL2Chain,
            })

            expect(getCode).toHaveBeenCalledWith(UNKNOWN_MASTER_COPY)
            expect(sdk).toBeUndefined()
            expect(Safe.init).not.toHaveBeenCalled()
          })
        })
      })

      it('rejects an unknown 1.5.0 mastercopy on a registered chain', async () => {
        const { sdk, getCode } = await init({
          chainId: '1',
          version: '1.5.0',
          implementation: UNKNOWN_MASTER_COPY,
          implementationVersionState: ImplementationVersionState.UNKNOWN,
          isL2Chain: false,
        })

        expect(getCode).toHaveBeenCalledWith(UNKNOWN_MASTER_COPY)
        expect(sdk).toBeUndefined()
      })

      describe('upgradeable L2 mastercopy', () => {
        beforeEach(() => {
          jest.mocked(isL2MasterCopyCodeHash).mockReturnValueOnce(true)
          jest.mocked(getL2MasterCopyVersionByCodeHash).mockReturnValueOnce('1.4.1+L2')
        })

        it.each([
          ['unregistered chain', UNREGISTERED],
          ['registered chain', '1'],
        ])('overrides the singleton on top of the chain-agnostic addresses on a %s', async (_, chainId) => {
          const { sdk, getCode } = await init({
            chainId,
            version: '1.5.0',
            implementation: UNKNOWN_MASTER_COPY,
            implementationVersionState: ImplementationVersionState.UNKNOWN,
            isL2Chain: true,
          })

          expect(getCode).toHaveBeenCalledWith(UNKNOWN_MASTER_COPY)
          expect(sdk).toBeDefined()
          expect(initArgs()).toEqual(
            expect.objectContaining({
              isL1SafeSingleton: false,
              contractNetworks: {
                [chainId]: expect.objectContaining({
                  safeSingletonAddress: UNKNOWN_MASTER_COPY,
                  safeProxyFactoryAddress: expect.any(String),
                  multiSendAddress: expect.any(String),
                  fallbackHandlerAddress: expect.any(String),
                }),
              },
            }),
          )
        })

        it.each([true, false])('only overrides the singleton on Tron with isL2Chain=%s', async (isL2Chain) => {
          const { sdk } = await init({
            chainId: TRON,
            version: '1.5.0',
            implementation: UNKNOWN_MASTER_COPY,
            implementationVersionState: ImplementationVersionState.UNKNOWN,
            isL2Chain,
          })

          expect(sdk).toBeDefined()
          expect(initArgs()).toEqual(
            expect.objectContaining({
              isL1SafeSingleton: false,
              contractNetworks: { [TRON]: { safeSingletonAddress: UNKNOWN_MASTER_COPY } },
            }),
          )
        })
      })
    })

    it('should return undefined if provider does not match safe', async () => {
      const chainId = '1'
      const safeChainId = '100'

      const mockProvider = new JsonRpcProvider()
      mockProvider.getNetwork = jest.fn().mockReturnValue({ chainId: BigInt(chainId) })

      const sdk = await initSafeSDK({
        provider: mockProvider,
        chainId: safeChainId,
        address: toBeHex('0x1', 20),
        version: null,
        implementation: '0xinvalid',
        implementationVersionState: ImplementationVersionState.UNKNOWN,
      })

      expect(sdk).toBeUndefined()
    })
  })
})
