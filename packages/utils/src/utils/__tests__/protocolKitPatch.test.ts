import Safe, { generateSignature, type SafeProvider } from '@safe-global/protocol-kit'
import { encodeAbiParameters } from 'viem'
import { getEip3770ShortName } from '@safe-global/utils/utils/chains'
import chains from '@safe-global/utils/config/chains'

// Exercises the yarn patch of @safe-global/protocol-kit without mocking it
const TRON = '728126428'
const SHASTA = '2494104990'
const SAFE_ADDRESS = '0x0000000000000000000000000000000000000002'
const SIGNER_ADDRESS = '0x0000000000000000000000000000000000000001'
const VERSION_SELECTOR = '0xffa1ad74'
const SAFE_INIT_TIMEOUT = 20_000

const createEip1193Provider = (chainId: string, version: string) => ({
  request: async ({ method, params }: { method: string; params?: object | readonly unknown[] }) => {
    const [call] = (params ?? []) as Array<{ data?: string }>
    switch (method) {
      case 'eth_chainId':
        return `0x${BigInt(chainId).toString(16)}`
      case 'eth_getCode':
        return '0x6080'
      case 'eth_call':
        return call?.data?.startsWith(VERSION_SELECTOR) ? encodeAbiParameters([{ type: 'string' }], [version]) : '0x'
      default:
        throw new Error(`Unexpected RPC method ${method}`)
    }
  },
})

const createSafeProvider = (chainId: string, signature: string) =>
  ({
    getSignerAddress: async () => SIGNER_ADDRESS,
    signMessage: async () => signature,
    getChainId: async () => BigInt(chainId),
  }) as unknown as SafeProvider

describe('protocol-kit patch', () => {
  describe('EIP-3770 networks', () => {
    it.each([
      [TRON, 'trx'],
      [SHASTA, 'trx-shasta'],
      ['484', 'camp'],
      ['714', 'eden'],
      ['784', 'ritual'],
      ['904', 'ault'],
      ['1155', 'intuition-mainnet'],
      ['2288', 'moca'],
      ['3223', 'xo-network'],
      ['4114', 'citrea-mainnet'],
      ['10904', 'ault-testnet'],
      ['20310', 'alpen3'],
      ['29032', 'alpen'],
      ['69000', 'anime'],
      ['72957', 'RLS'],
    ])('resolves the shortName of %s', (chainId, shortName) => {
      expect(getEip3770ShortName(chainId)).toBe(shortName)
    })

    it('resolves the Tron chainId from its shortName', () => {
      expect(chains.trx).toBe(TRON)
      expect(chains['trx-shasta']).toBe(SHASTA)
    })
  })

  describe('Tron signatures', () => {
    it.each(['3a', '3b'])('keeps v=0x%s on Tron', async (v) => {
      const signature = `0x${'11'.repeat(64)}${v}`

      for (const chainId of [TRON, SHASTA]) {
        const safeSignature = await generateSignature(createSafeProvider(chainId, signature), `0x${'22'.repeat(32)}`)
        expect(safeSignature.data).toBe(signature)
      }
    })

    it.each(['3a', '3b'])('rejects v=0x%s on other chains', async (v) => {
      const signature = `0x${'11'.repeat(64)}${v}`

      await expect(generateSignature(createSafeProvider('1', signature), `0x${'22'.repeat(32)}`)).rejects.toThrow(
        'Invalid signature',
      )
    })
  })

  describe('Tron Safe version', () => {
    it.each([TRON, SHASTA])(
      'uses the 1.4.1 contracts for a 1.5.0 Safe on %s',
      async (chainId) => {
        const safe = await Safe.init({ provider: createEip1193Provider(chainId, '1.5.0'), safeAddress: SAFE_ADDRESS })

        expect(safe.getContractVersion()).toBe('1.4.1')
      },
      SAFE_INIT_TIMEOUT,
    )

    it(
      'keeps 1.5.0 on other chains',
      async () => {
        const safe = await Safe.init({ provider: createEip1193Provider('1', '1.5.0'), safeAddress: SAFE_ADDRESS })

        expect(safe.getContractVersion()).toBe('1.5.0')
      },
      SAFE_INIT_TIMEOUT,
    )
  })
})
