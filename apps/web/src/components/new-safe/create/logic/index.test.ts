import { JsonRpcProvider, toBeHex } from 'ethers'
import { EMPTY_DATA, ZERO_ADDRESS } from '@safe-global/utils/utils/constants'
import * as web3 from '@/hooks/wallets/web3'
import Safe from '@safe-global/protocol-kit'
import {
  relaySafeCreation,
  getRedirect,
  createNewSafe,
  createNewUndeployedSafeWithoutSalt,
  estimateSafeCreationGas,
} from '@/components/new-safe/create/logic/index'
import { activateReplayedSafe } from '@/features/counterfactual/services'
import { chainBuilder } from '@/tests/builders/chains'
import { type ReplayedSafeProps } from '@safe-global/utils/features/counterfactual/store/types'
import { faker } from '@faker-js/faker'
import { ECOSYSTEM_ID_ADDRESS } from '@/config/constants'
import {
  getCompatibilityFallbackHandlerDeployments,
  getFallbackHandlerDeployment,
  getProxyFactoryDeployment,
  getProxyFactoryDeployments,
  getSafeL2SingletonDeployment,
  getSafeL2SingletonDeployments,
  getSafeSingletonDeployment,
  getSafeToL2SetupDeployment,
} from '@safe-global/safe-deployments'
import type { SafeVersion } from '@safe-global/types-kit'
import { sameAddress } from '@safe-global/utils/utils/addresses'
import { Safe_to_l2_setup__factory } from '@safe-global/utils/types/contracts'
import { FEATURES, getLatestSafeVersion } from '@safe-global/utils/utils/chains'
import type { SingletonDeploymentV2 } from '@safe-global/safe-deployments'
import { http, HttpResponse } from 'msw'
import { server } from '@/tests/server'
import { GATEWAY_URL } from '@/config/gateway'
import { fail } from 'assert'
import type * as SafeDeploymentsModule from '@safe-global/safe-deployments'

const safeDeploymentHandlers = jest.requireActual('@safe-global/safe-deployments/dist/handler') as Pick<
  typeof SafeDeploymentsModule,
  'getCompatibilityFallbackHandlerDeployments'
>

const provider = new JsonRpcProvider(undefined, { name: 'ethereum', chainId: 1 })

const latestSafeVersion = getLatestSafeVersion(
  chainBuilder().with({ chainId: '1', recommendedMasterCopyVersion: '1.4.1' }).build(),
)

describe('create/logic', () => {
  describe('createNewSafeViaRelayer', () => {
    const owner1 = toBeHex('0x1', 20)
    const owner2 = toBeHex('0x2', 20)

    const mockChainInfo = chainBuilder()
      .with({
        chainId: '1',
        l2: false,
        recommendedMasterCopyVersion: '1.4.1',
      })
      .build()

    const mockProxyFactoryAddress = faker.finance.ethereumAddress()
    const mockFallbackHandlerAddress = faker.finance.ethereumAddress()
    const mockSafeContractAddress = faker.finance.ethereumAddress()

    beforeAll(() => {
      jest.resetAllMocks()
      jest.spyOn(web3, 'getWeb3ReadOnly').mockImplementation(() => provider)

      // Initialize store for tests that need it (e.g., relaySafeCreation)
      const { makeStore, setStoreInstance } = require('@/store')
      const testStore = makeStore({}, { skipBroadcast: true })
      setStoreInstance(testStore)
    })

    beforeEach(() => {
      // No contract mocking needed - tests use mock addresses directly in undeployedSafeProps
      jest.clearAllMocks()
    })

    it('returns taskId if create Safe successfully relayed', async () => {
      const undeployedSafeProps: ReplayedSafeProps = {
        safeAccountConfig: {
          owners: [owner1, owner2],
          threshold: 1,
          data: EMPTY_DATA,
          to: ZERO_ADDRESS,
          fallbackHandler: mockFallbackHandlerAddress,
          paymentReceiver: ZERO_ADDRESS,
          payment: 0,
          paymentToken: ZERO_ADDRESS,
        },
        safeVersion: latestSafeVersion,
        factoryAddress: mockProxyFactoryAddress,
        masterCopy: mockSafeContractAddress,
        saltNonce: '69',
      }

      const expectedTaskId = '0x123'

      // Setup MSW handler for relay endpoint
      server.use(
        http.post(`${GATEWAY_URL}/v1/chains/1/relay`, () => {
          return HttpResponse.json({ taskId: expectedTaskId })
        }),
      )

      const taskId = await relaySafeCreation(mockChainInfo, undeployedSafeProps)

      expect(taskId).toEqual(expectedTaskId)
    })

    it('should throw an error if relaying fails', async () => {
      const undeployedSafeProps: ReplayedSafeProps = {
        safeAccountConfig: {
          owners: [owner1, owner2],
          threshold: 1,
          data: EMPTY_DATA,
          to: ZERO_ADDRESS,
          fallbackHandler: faker.finance.ethereumAddress(),
          paymentReceiver: ZERO_ADDRESS,
          payment: 0,
          paymentToken: ZERO_ADDRESS,
        },
        safeVersion: latestSafeVersion,
        factoryAddress: faker.finance.ethereumAddress(),
        masterCopy: faker.finance.ethereumAddress(),
        saltNonce: '69',
      }

      // Setup MSW handler to return a server error that RTK treats as a fetch error
      server.use(
        http.post(`${GATEWAY_URL}/v1/chains/1/relay`, () => {
          return HttpResponse.error()
        }),
      )

      // RTK's fetchBaseQuery returns a rejected promise for network errors
      try {
        await relaySafeCreation(mockChainInfo, undeployedSafeProps)
        fail('Should have thrown an error')
      } catch (error) {
        console.log('error', error)
        // Error should be thrown
        expect(error).toBeDefined()
      }
    })
  })
  describe('estimateSafeCreationGas', () => {
    it('estimates against the factory of the replayed creation, not the version-derived one', async () => {
      // A replayed creation whose factory differs from the safeVersion's canonical
      // factory (e.g. a 1.5.0 Safe created through the 1.4.1 SafeProxyFactory) —
      // estimating against the wrong factory deploys different proxy bytecode and
      // underestimates the gas, making the real activation run out of gas.
      const replayedProps: ReplayedSafeProps = {
        factoryAddress: getProxyFactoryDeployment({ version: '1.4.1', network: '1' })?.defaultAddress!,
        masterCopy: getSafeL2SingletonDeployment({ version: '1.5.0', network: '1' })?.defaultAddress!,
        saltNonce: '0',
        safeVersion: '1.5.0',
        safeAccountConfig: {
          owners: [faker.finance.ethereumAddress()],
          threshold: 1,
          to: ZERO_ADDRESS,
          data: EMPTY_DATA,
          fallbackHandler: faker.finance.ethereumAddress(),
          paymentReceiver: ZERO_ADDRESS,
        },
      }
      const estimatedGas = faker.number.bigInt()
      const estimateGas = jest.fn().mockResolvedValue(estimatedGas)
      const provider = { estimateGas } as unknown as JsonRpcProvider
      const from = faker.finance.ethereumAddress()

      const gas = await estimateSafeCreationGas(
        chainBuilder().with({ chainId: '1' }).build(),
        provider,
        from,
        replayedProps,
      )

      expect(estimateGas).toHaveBeenCalledWith(
        expect.objectContaining({
          from,
          to: replayedProps.factoryAddress,
        }),
      )
      expect(gas).toBe(estimatedGas)
    })
  })

  describe('getRedirect', () => {
    it("should redirect to home for any redirect that doesn't start with /apps", () => {
      const expected = {
        pathname: '/home',
        query: {
          safe: 'sep:0x1234',
        },
      }
      expect(getRedirect('sep', '0x1234', 'https://google.com')).toEqual(expected)
      expect(getRedirect('sep', '0x1234', '/queue')).toEqual(expected)
    })

    it('should redirect to an app if an app URL is passed', () => {
      expect(getRedirect('sep', '0x1234', '/apps?appUrl=https://safe-eth.everstake.one/?chain=eth')).toEqual(
        '/apps?appUrl=https://safe-eth.everstake.one/?chain=eth&safe=sep:0x1234',
      )

      expect(getRedirect('sep', '0x1234', '/apps?appUrl=https://safe-eth.everstake.one')).toEqual(
        '/apps?appUrl=https://safe-eth.everstake.one&safe=sep:0x1234',
      )
    })
  })

  describe('createNewUndeployedSafeWithoutSalt', () => {
    it('should resolve addresses chain-agnostically for unregistered chains', () => {
      const result = createNewUndeployedSafeWithoutSalt(
        '1.4.1',
        {
          owners: [faker.finance.ethereumAddress()],
          threshold: 1,
        },
        chainBuilder().with({ chainId: 'NON_EXISTING' }).build(),
      )

      // Chain-agnostic fallback resolves canonical addresses for 1.4.1+
      expect(result.factoryAddress).toBeDefined()
      expect(result.masterCopy).toBeDefined()
      expect(result.safeAccountConfig.fallbackHandler).toBeDefined()
    })

    it('should use l1 masterCopy and no migration on l1s without multichain feature', () => {
      const safeSetup = {
        owners: [faker.finance.ethereumAddress()],
        threshold: 1,
      }
      expect(
        createNewUndeployedSafeWithoutSalt(
          '1.4.1',
          safeSetup,
          chainBuilder()
            .with({ chainId: '1' })
            // Multichain creation is toggled off
            .with({ features: [FEATURES.COUNTERFACTUAL] as any })
            .with({ l2: false })
            .build(),
        ),
      ).toEqual({
        safeAccountConfig: {
          ...safeSetup,
          fallbackHandler: getFallbackHandlerDeployment({ version: '1.4.1', network: '1' })?.defaultAddress,
          to: ZERO_ADDRESS,
          data: EMPTY_DATA,
          paymentReceiver: ECOSYSTEM_ID_ADDRESS,
        },
        safeVersion: '1.4.1',
        masterCopy: getSafeSingletonDeployment({ version: '1.4.1', network: '1' })?.defaultAddress,
        factoryAddress: getProxyFactoryDeployment({ version: '1.4.1', network: '1' })?.defaultAddress,
      })
    })

    it('should use l2 masterCopy and no migration on l2s without multichain feature', () => {
      const safeSetup = {
        owners: [faker.finance.ethereumAddress()],
        threshold: 1,
      }
      expect(
        createNewUndeployedSafeWithoutSalt(
          '1.4.1',
          safeSetup,
          chainBuilder()
            .with({ chainId: '137' })
            // Multichain creation is toggled off
            .with({ features: [FEATURES.COUNTERFACTUAL] as any })
            .with({ recommendedMasterCopyVersion: '1.4.1' })
            .with({ l2: true })
            .build(),
        ),
      ).toEqual({
        safeAccountConfig: {
          ...safeSetup,
          fallbackHandler: getFallbackHandlerDeployment({ version: '1.4.1', network: '137' })?.defaultAddress,
          to: ZERO_ADDRESS,
          data: EMPTY_DATA,
          paymentReceiver: ECOSYSTEM_ID_ADDRESS,
        },
        safeVersion: '1.4.1',
        masterCopy: getSafeL2SingletonDeployment({ version: '1.4.1', network: '137' })?.defaultAddress,
        factoryAddress: getProxyFactoryDeployment({ version: '1.4.1', network: '137' })?.defaultAddress,
      })
    })

    it('should use l2 masterCopy and no migration on l2s with multichain feature but on old version', () => {
      const safeSetup = {
        owners: [faker.finance.ethereumAddress()],
        threshold: 1,
      }
      expect(
        createNewUndeployedSafeWithoutSalt(
          '1.3.0',
          safeSetup,
          chainBuilder()
            .with({ chainId: '137' })
            // Multichain creation is toggled on
            .with({ features: [FEATURES.COUNTERFACTUAL, FEATURES.MULTI_CHAIN_SAFE_CREATION] as any })
            .with({ recommendedMasterCopyVersion: '1.3.0' })
            .with({ l2: true })
            .build(),
        ),
      ).toEqual({
        safeAccountConfig: {
          ...safeSetup,
          fallbackHandler: getFallbackHandlerDeployment({ version: '1.3.0', network: '137' })?.defaultAddress,
          to: ZERO_ADDRESS,
          data: EMPTY_DATA,
          paymentReceiver: ECOSYSTEM_ID_ADDRESS,
        },
        safeVersion: '1.3.0',
        masterCopy: getSafeL2SingletonDeployment({ version: '1.3.0', network: '137' })?.defaultAddress,
        factoryAddress: getProxyFactoryDeployment({ version: '1.3.0', network: '137' })?.defaultAddress,
      })
    })

    it('should normalize EIP-1191 owners on RSK chains with the Rootstock support flag', () => {
      const rskOwner = '0x52908400098527886E0F7030069857D2E4169ee7'
      const chainSetup = chainBuilder()
        .with({ chainId: '30', recommendedMasterCopyVersion: '1.4.1', features: [FEATURES.ROOTSTOCK_SUPPORT] })
        .build()

      const result = createNewUndeployedSafeWithoutSalt('1.4.1', { owners: [rskOwner], threshold: 1 }, chainSetup)

      expect(result.safeAccountConfig.owners).toEqual(['0x52908400098527886E0F7030069857D2E4169EE7'])
    })

    it('should keep owners unchanged on RSK chains without the Rootstock support flag', () => {
      const rskOwner = '0x52908400098527886E0F7030069857D2E4169ee7'
      const chainSetup = chainBuilder()
        .with({ chainId: '30', recommendedMasterCopyVersion: '1.4.1', features: [] })
        .build()

      const result = createNewUndeployedSafeWithoutSalt('1.4.1', { owners: [rskOwner], threshold: 1 }, chainSetup)

      expect(result.safeAccountConfig.owners).toEqual([rskOwner])
    })

    it('should keep owners unchanged on non-RSK chains', () => {
      const lowercaseOwner = '0x52908400098527886e0f7030069857d2e4169ee7'
      const chainSetup = chainBuilder().with({ chainId: '1', recommendedMasterCopyVersion: '1.4.1' }).build()

      const result = createNewUndeployedSafeWithoutSalt('1.4.1', { owners: [lowercaseOwner], threshold: 1 }, chainSetup)

      expect(result.safeAccountConfig.owners).toEqual([lowercaseOwner])
    })

    it('should use l1 masterCopy and migration on l2s with multichain feature', () => {
      const safeSetup = {
        owners: [faker.finance.ethereumAddress()],
        threshold: 1,
      }
      const chainSetup = chainBuilder()
        .with({ chainId: '137' })
        // Multichain creation is toggled on
        .with({ features: [FEATURES.COUNTERFACTUAL, FEATURES.MULTI_CHAIN_SAFE_CREATION] as any })
        .with({ recommendedMasterCopyVersion: '1.4.1' })
        .with({ l2: true })
        .build()

      const safeL2SingletonDeployment = getSafeL2SingletonDeployment({
        version: '1.4.1',
        network: '137',
      })?.defaultAddress

      const safeToL2SetupDeployment = getSafeToL2SetupDeployment({ version: '1.4.1', network: chainSetup.chainId })
      const safeToL2SetupAddress = safeToL2SetupDeployment?.networkAddresses[chainSetup.chainId]
      const safeToL2SetupInterface = Safe_to_l2_setup__factory.createInterface()

      expect(createNewUndeployedSafeWithoutSalt('1.4.1', safeSetup, chainSetup)).toEqual({
        safeAccountConfig: {
          ...safeSetup,
          fallbackHandler: getFallbackHandlerDeployment({ version: '1.4.1', network: '137' })?.defaultAddress,
          to: safeToL2SetupAddress,
          data:
            safeL2SingletonDeployment &&
            safeToL2SetupInterface.encodeFunctionData('setupToL2', [safeL2SingletonDeployment]),
          paymentReceiver: ECOSYSTEM_ID_ADDRESS,
        },
        safeVersion: '1.4.1',
        masterCopy: getSafeSingletonDeployment({ version: '1.4.1', network: '137' })?.defaultAddress,
        factoryAddress: getProxyFactoryDeployment({ version: '1.4.1', network: '137' })?.defaultAddress,
      })
    })

    it('should pair 1.5.0 creations with the 1.5.0 SafeToL2Setup', () => {
      const safeSetup = {
        owners: [faker.finance.ethereumAddress()],
        threshold: 1,
      }
      const chainSetup = chainBuilder()
        .with({ chainId: '137' })
        // Multichain creation is toggled on
        .with({ features: [FEATURES.COUNTERFACTUAL, FEATURES.MULTI_CHAIN_SAFE_CREATION] as any })
        .with({ recommendedMasterCopyVersion: '1.5.0' })
        .with({ l2: true })
        .build()

      const safeL2SingletonDeployment = getSafeL2SingletonDeployment({
        version: '1.5.0',
        network: '137',
      })?.defaultAddress

      const safeToL2SetupDeployment = getSafeToL2SetupDeployment({ version: '1.5.0', network: chainSetup.chainId })
      const safeToL2SetupAddress = safeToL2SetupDeployment?.networkAddresses[chainSetup.chainId]
      const safeToL2SetupInterface = Safe_to_l2_setup__factory.createInterface()

      expect(createNewUndeployedSafeWithoutSalt('1.5.0', safeSetup, chainSetup)).toEqual({
        safeAccountConfig: {
          ...safeSetup,
          fallbackHandler: getFallbackHandlerDeployment({ version: '1.5.0', network: '137' })?.defaultAddress,
          to: safeToL2SetupAddress,
          data:
            safeL2SingletonDeployment &&
            safeToL2SetupInterface.encodeFunctionData('setupToL2', [safeL2SingletonDeployment]),
          paymentReceiver: ECOSYSTEM_ID_ADDRESS,
        },
        safeVersion: '1.5.0',
        masterCopy: getSafeSingletonDeployment({ version: '1.5.0', network: '137' })?.defaultAddress,
        factoryAddress: getProxyFactoryDeployment({ version: '1.5.0', network: '137' })?.defaultAddress,
      })
    })

    it('should use l2 masterCopy and no migration on zkSync', () => {
      const safeSetup = {
        owners: [faker.finance.ethereumAddress()],
        threshold: 1,
      }
      expect(
        createNewUndeployedSafeWithoutSalt(
          '1.3.0',
          safeSetup,
          chainBuilder()
            .with({ chainId: '324' })
            // Multichain and 1.4.1 creation is toggled off
            .with({ features: [FEATURES.COUNTERFACTUAL] as any })
            .with({ recommendedMasterCopyVersion: '1.3.0' })
            .with({ l2: true })
            .build(),
        ),
      ).toEqual({
        safeAccountConfig: {
          ...safeSetup,
          fallbackHandler: getFallbackHandlerDeployment({ version: '1.3.0', network: '324' })?.defaultAddress,
          to: ZERO_ADDRESS,
          data: EMPTY_DATA,
          paymentReceiver: ECOSYSTEM_ID_ADDRESS,
        },
        safeVersion: '1.3.0',
        masterCopy: getSafeL2SingletonDeployment({ version: '1.3.0', network: '324' })?.defaultAddress,
        factoryAddress: getProxyFactoryDeployment({ version: '1.3.0', network: '324' })?.defaultAddress,
      })
    })

    it('creates zksync-flavour (EraVM) Safes on a zk-flagged chain, even with multichain creation on', () => {
      // Production CGW sets `zk: false` for zkSync Era, so real zkSync creations resolve the
      // canonical (EVM) contracts — EraVM Safes cannot upgrade past 1.4.1 (no zksync flavour
      // from 1.5.0). This documents the EraVM path for any chain still flagged `zk: true`.
      const safeSetup = {
        owners: [faker.finance.ethereumAddress()],
        threshold: 1,
      }
      const zkChain = chainBuilder()
        .with({ chainId: '324' })
        .with({ features: [FEATURES.COUNTERFACTUAL, FEATURES.MULTI_CHAIN_SAFE_CREATION] as any })
        .with({ recommendedMasterCopyVersion: '1.4.1' })
        .with({ l2: true })
        .with({ zk: true })
        .build()

      const ZKSYNC_L1_141 = '0xC35F063962328aC65cED5D4c3fC5dEf8dec68dFa'
      const ZKSYNC_L2_141 = '0x610fcA2e0279Fa1F8C00c8c2F71dF522AD469380'
      const ZKSYNC_SETUP_TO_L2 = '0x199A9df0224031c20Cc27083A4164c9c8F1Bcb39'
      const ZKSYNC_FALLBACK_HANDLER = '0x9301E98DD367135f21bdF66f342A249c9D5F9069'
      const ZKSYNC_PROXY_FACTORY = '0xc329D02fd8CB2fc13aa919005aF46320794a8629'
      const safeToL2SetupInterface = Safe_to_l2_setup__factory.createInterface()

      expect(createNewUndeployedSafeWithoutSalt('1.4.1', safeSetup, zkChain)).toEqual({
        safeAccountConfig: {
          ...safeSetup,
          fallbackHandler: ZKSYNC_FALLBACK_HANDLER,
          to: ZKSYNC_SETUP_TO_L2,
          data: safeToL2SetupInterface.encodeFunctionData('setupToL2', [ZKSYNC_L2_141]),
          paymentReceiver: ECOSYSTEM_ID_ADDRESS,
        },
        safeVersion: '1.4.1',
        masterCopy: ZKSYNC_L1_141,
        factoryAddress: ZKSYNC_PROXY_FACTORY,
      })
    })

    it('prefers canonical address when not first in networkAddresses', () => {
      const chain = chainBuilder()
        .with({ chainId: '1' })
        .with({ features: [FEATURES.COUNTERFACTUAL] as any })
        .with({ l2: false })
        .build()

      const safeSetup = {
        owners: [faker.finance.ethereumAddress()],
        threshold: 1,
      }

      const canonical = faker.finance.ethereumAddress()
      const firstNonCanonical = faker.finance.ethereumAddress()

      const mockDeployment: SingletonDeploymentV2 = {
        version: '1.4.1',
        contractName: 'CompatibilityFallbackHandler',
        networkAddresses: { [chain.chainId]: [firstNonCanonical, canonical] },
        deployments: {
          canonical: { address: canonical },
        },
        defaultAddress: canonical,
      } as unknown as SingletonDeploymentV2

      const spy = jest
        .spyOn(safeDeploymentHandlers, 'getCompatibilityFallbackHandlerDeployments')
        .mockReturnValueOnce(mockDeployment)

      const result = createNewUndeployedSafeWithoutSalt('1.4.1', safeSetup, chain)

      expect(result.safeAccountConfig.fallbackHandler).toEqual(canonical)

      spy.mockRestore()
    })

    it('uses the address registered for the chain when the chain does not register the canonical one', () => {
      // Tron and eip155-only chains only have their own deployments, the canonical address is not deployed there
      const chain = chainBuilder()
        .with({ chainId: '1' })
        .with({ features: [FEATURES.COUNTERFACTUAL] as any })
        .with({ l2: false })
        .build()

      const safeSetup = {
        owners: [faker.finance.ethereumAddress()],
        threshold: 1,
      }

      const canonical = faker.finance.ethereumAddress()
      const otherFlavour = faker.finance.ethereumAddress()

      const mockDeployment: SingletonDeploymentV2 = {
        version: '1.4.1',
        contractName: 'CompatibilityFallbackHandler',
        networkAddresses: { [chain.chainId]: [otherFlavour] },
        deployments: {
          canonical: { address: canonical },
        },
        defaultAddress: canonical,
      } as unknown as SingletonDeploymentV2

      const spy = jest
        .spyOn(safeDeploymentHandlers, 'getCompatibilityFallbackHandlerDeployments')
        .mockReturnValueOnce(mockDeployment)

      const result = createNewUndeployedSafeWithoutSalt('1.4.1', safeSetup, chain)

      expect(result.safeAccountConfig.fallbackHandler).toEqual(otherFlavour)

      spy.mockRestore()
    })

    describe('registered chain addresses', () => {
      const safeSetup = {
        owners: [faker.finance.ethereumAddress()],
        threshold: 1,
      }

      const registeredAddress = (
        getDeployments: typeof getProxyFactoryDeployments,
        version: string,
        chainId: string,
      ) => {
        const deployment = getDeployments({ version, network: chainId })
        const addresses = ([] as string[]).concat(deployment?.networkAddresses[chainId] ?? [])
        const canonical = deployment?.deployments.canonical?.address
        return addresses.find((address) => sameAddress(address, canonical)) ?? addresses[0]
      }

      const buildChain = (chainId: string, version: string) =>
        chainBuilder()
          .with({ chainId, recommendedMasterCopyVersion: version, l2: true, zk: false })
          .with({ features: [FEATURES.COUNTERFACTUAL] as any })
          .build()

      it.each([
        ['Tron', '728126428', '1.4.1'],
        ['Shasta', '2494104990', '1.4.1'],
        ['18', '18', '1.3.0'],
        ['28', '28', '1.3.0'],
        ['1155', '1155', '1.3.0'],
        ['5001', '5001', '1.3.0'],
      ])('uses the addresses registered for %s', (_, chainId, version) => {
        const result = createNewUndeployedSafeWithoutSalt(
          version as SafeVersion,
          safeSetup,
          buildChain(chainId, version),
        )

        expect(result.factoryAddress).toBe(registeredAddress(getProxyFactoryDeployments, version, chainId))
        expect(result.masterCopy).toBe(registeredAddress(getSafeL2SingletonDeployments, version, chainId))
        expect(result.safeAccountConfig.fallbackHandler).toBe(
          registeredAddress(getCompatibilityFallbackHandlerDeployments, version, chainId),
        )
        expect(result.factoryAddress).not.toBe(getProxyFactoryDeployments({ version })?.deployments.canonical?.address)
      })

      it('uses the Tron factory, singleton and fallback handler', () => {
        const result = createNewUndeployedSafeWithoutSalt('1.4.1', safeSetup, buildChain('728126428', '1.4.1'))

        expect(result.factoryAddress.toLowerCase()).toMatch(/^0x39235a65/)
        expect(result.masterCopy.toLowerCase()).toMatch(/^0x5c03b263/)
        expect(result.safeAccountConfig.fallbackHandler.toLowerCase()).toMatch(/^0x3f70526e/)
      })

      it('uses the eip155 factory on 28', () => {
        const result = createNewUndeployedSafeWithoutSalt('1.3.0', safeSetup, buildChain('28', '1.3.0'))

        expect(result.factoryAddress).toBe(
          getProxyFactoryDeployments({ version: '1.3.0' })?.deployments.eip155?.address,
        )
      })

      it('throws for a version that is not deployed on Tron', () => {
        expect(() => createNewUndeployedSafeWithoutSalt('1.3.0', safeSetup, buildChain('728126428', '1.4.1'))).toThrow(
          'No Safe deployment found',
        )
      })

      it('uses the canonical addresses on a chain missing from safe-deployments', () => {
        const result = createNewUndeployedSafeWithoutSalt('1.3.0', safeSetup, buildChain('123456789', '1.3.0'))

        expect(result.factoryAddress).toBe(
          getProxyFactoryDeployments({ version: '1.3.0' })?.deployments.canonical?.address,
        )
        expect(result.masterCopy).toBe(
          getSafeL2SingletonDeployments({ version: '1.3.0' })?.deployments.canonical?.address,
        )
      })

      it('uses the canonical addresses on 99999', () => {
        const result = createNewUndeployedSafeWithoutSalt('1.4.1', safeSetup, buildChain('99999', '1.4.1'))

        expect(result.factoryAddress).toBe(
          getProxyFactoryDeployments({ version: '1.4.1' })?.deployments.canonical?.address,
        )
        expect(result.masterCopy).toBe(
          getSafeL2SingletonDeployments({ version: '1.4.1' })?.deployments.canonical?.address,
        )
      })
    })
  })

  describe('createNewSafe', () => {
    const owner = faker.finance.ethereumAddress()
    const hash = `0x${'ab'.repeat(32)}`
    const replayedProps: ReplayedSafeProps = {
      safeAccountConfig: {
        owners: [owner],
        threshold: 1,
        data: EMPTY_DATA,
        to: ZERO_ADDRESS,
        fallbackHandler: ZERO_ADDRESS,
        paymentReceiver: ZERO_ADDRESS,
        payment: 0,
        paymentToken: ZERO_ADDRESS,
      },
      safeVersion: latestSafeVersion,
      factoryAddress: faker.finance.ethereumAddress(),
      masterCopy: faker.finance.ethereumAddress(),
      saltNonce: '69',
    }
    const predictedProps = { safeAccountConfig: { owners: [owner], threshold: 1 }, safeDeploymentConfig: {} }
    const pendingTransaction = {
      hash,
      blockHash: null,
      blockNumber: null,
      transactionIndex: null,
      from: owner,
      to: replayedProps.factoryAddress,
      gas: '0x1',
      gasPrice: '0x1',
      input: '0x',
      nonce: '0x0',
      value: '0x0',
      type: '0x0',
      v: '0x1b',
      r: `0x${'11'.repeat(32)}`,
      s: `0x${'22'.repeat(32)}`,
    }

    const create = async (chainId: string, props: Parameters<typeof createNewSafe>[1]) => {
      const requested: string[] = []
      const answers: Record<string, unknown> = {
        eth_chainId: toBeHex(chainId),
        eth_accounts: [owner],
        eth_blockNumber: '0x1',
        eth_sendTransaction: hash,
        eth_getTransactionByHash: pendingTransaction,
      }
      const walletProvider = {
        request: async ({ method }: { method: string }) => {
          requested.push(method)
          return answers[method]
        },
      }
      const callback = jest.fn()
      const chain = chainBuilder().with({ chainId }).build()

      await createNewSafe(walletProvider, props, chain, { gasLimit: 1 }, callback, undefined, activateReplayedSafe)

      expect(callback).toHaveBeenCalledWith(hash)
      return requested
    }

    beforeEach(() => {
      jest.spyOn(Safe, 'init').mockResolvedValue({
        createSafeDeploymentTransaction: async () => ({ to: replayedProps.factoryAddress, value: '0', data: '0x1234' }),
      } as unknown as Safe)
    })

    afterEach(() => jest.restoreAllMocks())

    it.each([
      ['replayed', replayedProps],
      ['predicted', predictedProps],
    ])('hands the hash over on Tron without waiting for the transaction to be readable (%s)', async (_name, props) => {
      const requested = await create('728126428', props)

      expect(requested).toContain('eth_sendTransaction')
      expect(requested).not.toContain('eth_getTransactionByHash')
    })

    it.each([
      ['replayed', replayedProps],
      ['predicted', predictedProps],
    ])('still looks the sent transaction up on other chains (%s)', async (_name, props) => {
      const requested = await create('1', props)

      expect(requested).toContain('eth_getTransactionByHash')
    })
  })
})
