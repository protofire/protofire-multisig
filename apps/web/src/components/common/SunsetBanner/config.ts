import type { SunsetBannerConfig } from './types'

export const SUNSET_BANNERS = [
  {
    id: 'crossfi',
    chainIds: ['4157', '4158'],
    title: 'CrossFi Safe Support Sunsetting',
    description: 'Dear users, Support for Safe on CrossFi will end soon. Please withdraw your funds until {date}.',
    deadline: '2029-04-17',
  },
  {
    id: 'mantra',
    chainIds: ['5887', '5888'],
    title: 'Mantra is moving to a dedicated Safe instance',
    description:
      'Dear users, support for **Mantra Mainnet** is moving to the dedicated Safe instance: [https://safe.mantracha.in](https://safe.mantracha.in)\n' +
      'To transfer your local Safe settings, please use **Settings → Data Export** in the current interface.',
  },
  {
    id: 'lisk',
    chainIds: ['1135', '4202'],
    title: 'Lisk Support Sunsetting',
    description:
      'Dear users, Support for Lisk will end soon. Please withdraw your funds until {date}. ' +
      'For further details regarding the shutdown, please refer to [this page](https://support.lisk.com/faq/lisk-chain-closure).',
    deadline: '2026-10-30',
  },
  {
    id: 'blast',
    chainIds: ['81457', '168587773'],
    title: 'Blast Support Sunsetting',
    description:
      'Dear users, Support for Blast will end soon. Please withdraw your funds until {date}. ' +
      'For further details regarding the shutdown, please refer to [this page](https://x.com/blast/status/2106032805280891073). ' +
      'Withdraw to Ethereum [guide](https://x.com/blast/status/2110154434860679595)',
    deadline: '2026-10-26',
  },
  {
    id: 'edu-chain',
    chainIds: ['41923', '656476'],
    title: 'EDU Chain Support Sunsetting',
    description:
      'EDU Chain is being sunset on {date}. This Safe interface will be discontinued on that date. ' +
      'Please withdraw or move your funds before then. ' +
      '[Read more →](https://x.com/educhain_xyz/status/2105975593955144150)',
    deadline: '2026-12-23',
  },
  {
    id: 'cyber',
    chainIds: ['7560'],
    title: 'Cyber Support Sunsetting',
    description:
      'Cyber L2 shuts down on {date}. Safe on Cyber will be discontinued on that date. ' +
      'Please withdraw or move your funds before then. ' +
      '[Read the official announcement →](https://x.com/BuildOnCyber/status/2130500908547281374)',
    deadline: '2027-01-11',
  },
] satisfies SunsetBannerConfig[]
