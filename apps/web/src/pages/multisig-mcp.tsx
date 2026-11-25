import type { NextPage } from 'next'
import Head from 'next/head'
import { BRAND_NAME } from '@/config/constants'
import MultisigMcpPage from '@/components/multisig-mcp/MultisigMcpPage'

const MultisigMcp: NextPage = () => (
  <>
    <Head>
      <title>{`${BRAND_NAME} – Multisig MCP`}</title>
    </Head>

    <main>
      <MultisigMcpPage />
    </main>
  </>
)

export default MultisigMcp
