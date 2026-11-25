import { Box, Stack, Typography } from '@mui/material'
import CopyButton from '@/components/common/CopyButton'
import useSafeAddress from '@/hooks/useSafeAddress'
import { useCurrentChain } from '@/hooks/useChains'
import { trackEvent } from '@/services/analytics'
import { MULTISIG_MCP_EVENTS } from '@/services/analytics/events/multisigMcp'

const GENERIC_ACCOUNT = 'my multisig'

export const getExamplePrompts = (account: string) => [
  `What's waiting for signatures on ${account}?`,
  `Summarize last week's outgoing transfers from ${account} and flag anything unusual.`,
  `Decode the oldest pending transaction of ${account} and explain what it does.`,
]

export const usePromptAccount = (): string => {
  const safeAddress = useSafeAddress()
  const chain = useCurrentChain()
  return safeAddress && chain ? `${chain.shortName}:${safeAddress}` : GENERIC_ACCOUNT
}

const ExamplePrompts = ({ prompts }: { prompts: string[] }) => (
  <Stack gap={1}>
    {prompts.map((prompt) => (
      <Stack
        key={prompt}
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        gap={1}
        px={2}
        py={1}
        bgcolor="background.main"
        borderRadius="6px"
      >
        <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>
          {prompt}
        </Typography>
        <Box flexShrink={0}>
          <CopyButton text={prompt} onCopy={() => trackEvent(MULTISIG_MCP_EVENTS.COPY_PROMPT)} />
        </Box>
      </Stack>
    ))}
  </Stack>
)

export default ExamplePrompts
