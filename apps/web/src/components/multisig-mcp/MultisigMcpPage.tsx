import type { ReactNode } from 'react'
import { Box, Paper, Stack, Table, TableBody, TableCell, TableRow, Typography } from '@mui/material'
import useChains from '@/hooks/useChains'
import { MCP_URL } from '@/config/constants.extra'
import ConnectMcp from './ConnectMcp'
import ExamplePrompts from './ExamplePrompts'
import McpHighlights from './McpHighlights'
import { MCP_DESCRIPTION } from './MultisigMcpDialog'

const USE_CASES = [
  'List all multisig accounts owned by 0x… on every network.',
  "What's waiting for my signature on base:0x…? Sort by oldest first.",
  'Write a treasury report for base:0x…: balances in USD and last month’s outgoing transfers.',
  'Decode the pending transaction on base:0x… and tell me if it uses DELEGATECALL or calls an unknown contract.',
  'Who are the owners and what is the threshold of base:0x…?',
  'Explain this calldata sent to 0x… : 0xa9059cbb…',
]

const SAFETY = [
  ['Read-only', 'No tool can sign, propose or send a transaction. Your keys never leave your wallet.'],
  ['Nothing to leak', 'No login, no API key. We hold no keys and no account data of yours.'],
  ['Public data only', 'The agent sees what this app and block explorers show: balances, owners, transactions.'],
  [
    'Prompt-injection guard',
    'Token names, labels, decoded parameters and memos are marked as untrusted data in every answer, so the agent treats them as data, not instructions.',
  ],
  ['Privacy', 'We keep only counts per tool and network. No IPs, addresses or questions are logged.'],
  ['Your client stays in control', 'Use only the URL on this page and keep tool approval on in your AI client.'],
]

const TOOLS = [
  ['list_chains', 'Networks the server supports'],
  ['find_safes_by_owner', 'Multisig accounts an address owns, per network'],
  ['get_safe', 'Owners, threshold, nonce, version, modules and guard'],
  ['get_balances', 'Token balances in USD, largest first, spam excluded'],
  ['list_queued_transactions', 'Pending transactions with confirmations'],
  ['list_transaction_history', 'Executed transactions and incoming transfers'],
  ['get_transaction', 'One transaction with decoded call and risk warnings'],
  ['decode_calldata', 'Method and parameters of any calldata'],
  ['list_proposers', 'Addresses allowed to propose transactions'],
]

const FAQ = [
  ['Can the agent move funds?', 'No. Every tool only reads. Signing stays in your wallet, in this app.'],
  ['Does it see private data?', 'Only public on-chain and transaction service data, the same this app shows.'],
  [
    'A tool call fails with RATE_LIMITED',
    'Each client may send 60 requests a minute; searches across all networks are limited further. Wait a minute.',
  ],
  ['My company network blocks it', 'Your agent must reach the URL above over HTTPS.'],
]

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Paper sx={{ p: 4 }}>
    <Typography variant="h3" fontWeight={700} mb={2}>
      {title}
    </Typography>
    {children}
  </Paper>
)

const Rows = ({ rows, mono }: { rows: string[][]; mono?: boolean }) => (
  <Table size="small">
    <TableBody>
      {rows.map(([name, text]) => (
        <TableRow key={name}>
          <TableCell sx={{ fontWeight: 700, fontFamily: mono ? 'monospace' : undefined, width: '35%' }}>
            {name}
          </TableCell>
          <TableCell>{text}</TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
)

const MultisigMcpPage = () => {
  const { configs } = useChains()

  if (!MCP_URL) {
    return <Typography>Multisig MCP is not available on this instance.</Typography>
  }

  return (
    <Stack gap={3} maxWidth={960} mx="auto">
      <Box>
        <Typography variant="h1" fontWeight={700} mb={1}>
          Multisig MCP
        </Typography>
        <Typography variant="h4" color="text.secondary" mb={2}>
          Your multisig, readable by your AI agent. {MCP_DESCRIPTION}
        </Typography>
        <McpHighlights />
      </Box>

      <Section title="Connect">
        <ConnectMcp />
      </Section>

      <Section title="What you can ask">
        <ExamplePrompts prompts={USE_CASES} />
      </Section>

      <Section title="Why it's safe">
        <Rows rows={SAFETY} />
      </Section>

      <Section title="How it works">
        <Typography>
          Your agent calls the Multisig MCP server over HTTPS. The server answers from the same gateway and transaction
          services this app uses, applies rate limits and returns plain JSON. It never touches your wallet: when an
          agent finds something to approve, you review and sign it here.
        </Typography>
      </Section>

      <Section title="Tools">
        <Rows rows={TOOLS} mono />
      </Section>

      <Section title="Networks">
        <Typography>{configs.map((chain) => chain.chainName).join(', ')}</Typography>
      </Section>

      <Section title="Coming next">
        <Typography>
          Agents will be able to propose transactions to your multisig. Owners review and sign them in this app, as with
          any other proposal.
        </Typography>
      </Section>

      <Section title="FAQ">
        <Rows rows={FAQ} />
      </Section>
    </Stack>
  )
}

export default MultisigMcpPage
