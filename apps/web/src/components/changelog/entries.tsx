import type { ComponentType, ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { AppRoutes } from '@/config/routes'

const ClearSigningDemo = dynamic(() => import('./demo/ClearSigningDemo'))

export const CHANGELOG_TAGS = ['Features', 'Updates', 'Fixes'] as const
export type ChangelogTag = (typeof CHANGELOG_TAGS)[number]

export const TAG_LABELS: Record<ChangelogTag, string> = {
  Features: 'Feature',
  Updates: 'Update',
  Fixes: 'Fix',
}

export type ChangelogEntry = {
  id: string
  released: `${number}-${number}`
  tag: ChangelogTag
  title: string
  text: ReactNode
  note?: string
  feature?: FEATURES
  networks?: string[]
  demo?: ComponentType
  image?: { src: string; alt: string; width: number; height: number }
  cta?: { label: string; href: string }
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    id: 'private-queue',
    released: '2026-12',
    tag: 'Features',
    title: 'Private queue',
    text: "Transactions stay in each owner's browser and move between owners as a link.",
    note: 'Turn it on in Settings → Security tab, under Transaction privacy.',
    feature: FEATURES.PRIVATE_QUEUE,
    image: {
      src: '/images/changelog/private-queue-light.png',
      alt: 'Private queue screen: a field to paste a private link, and a table with one transaction',
      width: 2510,
      height: 656,
    },
  },
  {
    id: 'multisig-mcp',
    released: '2026-11',
    tag: 'Features',
    title: 'Multisig MCP',
    text: 'Let Claude, Codex, Cursor or VS Code read your balances, pending transactions and history. It is read-only: no tool can sign, propose or send a transaction.',
    cta: { label: 'Set it up', href: AppRoutes.multisigMcp },
  },
  {
    id: 'safe-setup-checklist',
    released: '2026-11',
    tag: 'Features',
    title: 'Safe setup checklist',
    text: 'A read-only overview of how your Safe is set up: signers and threshold, contract version, modules, transaction guard, fallback handler and account recovery.',
    feature: FEATURES.SAFE_HEALTH,
    image: {
      src: '/images/changelog/safe-setup.png',
      alt: 'Safe setup card with six checks: signers and threshold, contract version, Safe modules, transaction guard, fallback handler and account recovery',
      width: 2068,
      height: 542,
    },
  },
  {
    id: 'safe-1-5-0',
    released: '2026-11',
    tag: 'Updates',
    title: 'Safe v1.5.0 support',
    text: 'The app now works with Safe accounts on contract version 1.5.0.',
  },
  {
    id: 'hedera-evm-address',
    released: '2026-11',
    tag: 'Fixes',
    title: 'Hedera addresses on EVM networks',
    text: 'The EVM address is shown in place of the Hedera account ID.',
    networks: ['295'],
  },
  {
    id: 'recovery-more-networks',
    released: '2026-11',
    tag: 'Updates',
    title: 'Account recovery on more networks',
    text: 'Recovery now loads on networks where the explorer lookup or the Zodiac contracts were missing.',
    feature: FEATURES.RECOVERY,
  },
  {
    id: 'clear-signing',
    released: '2026-10',
    tag: 'Features',
    title: 'Clear signing',
    text: (
      <>
        See what a transaction does before you sign it. It works when you review a transaction <b>before execution</b>{' '}
        and on transactions waiting in your <b>queue</b>.
      </>
    ),
    note: 'Built on ERC-7730 descriptions with ERC-8176 attestations.',
    feature: FEATURES.ERC7730_ERC8176_CLEAR_SIGNING,
    demo: ClearSigningDemo,
  },
  {
    id: 'sponsored-transactions',
    released: '2026-10',
    tag: 'Features',
    title: 'Sponsored transactions',
    text: 'Create a Safe without paying gas: Protofire sponsors the transaction.',
    networks: ['11155111', '560048', '84532'],
    image: {
      src: '/images/changelog/sponsored-transactions.png',
      alt: 'Safe creation step: pay now as a sponsored free transaction, with gas fees sponsored by Protofire',
      width: 1390,
      height: 494,
    },
  },
  {
    id: 'pay-from-safe',
    released: '2026-10',
    tag: 'Features',
    title: 'Pay network fees from your Safe',
    text: 'When you execute a transaction, pay the network fee from the Safe in a stablecoin.',
    feature: FEATURES.PAY_FROM_SAFE,
    image: {
      src: '/images/changelog/pay-from-safe.png',
      alt: 'Pay from Safe switched on, with DAI as the fee token and the estimated fee paid from the Safe balance',
      width: 1286,
      height: 486,
    },
  },
  {
    id: 'bridge',
    released: '2026-10',
    tag: 'Features',
    title: 'LI.FI bridge',
    text: 'Move assets between networks with the LI.FI bridge, on every network that has swaps.',
    feature: FEATURES.BRIDGE,
  },
  {
    id: 'tron',
    released: '2026-10',
    tag: 'Features',
    title: 'Tron support',
    text: 'Create and manage Safe accounts on Tron with your TronLink wallet, using Tron addresses and paying network fees in TRX.',
    networks: ['728126428'],
    image: {
      src: '/images/changelog/tron.png',
      alt: 'Safe creation review on Tron Mainnet: a Tron signer address, a threshold of 1 out of 1 and the network fee in TRX',
      width: 1492,
      height: 718,
    },
  },
  {
    id: 'safenet-staking',
    released: '2026-09',
    tag: 'Features',
    title: 'Safenet staking app',
    text: 'Stake SAFE tokens in a dedicated Safenet Staking Safe app.',
    networks: ['1'],
    cta: {
      label: 'Open the app',
      href: `${AppRoutes.share.safeApp}?appUrl=https%3A%2F%2Fsafenet-staking.protofire.io&chain=eth`,
    },
  },
]
