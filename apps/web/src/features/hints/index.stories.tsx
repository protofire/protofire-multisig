import type { Meta, StoryObj } from '@storybook/react'
import { Box } from '@mui/material'
import { withMockProvider } from '@/storybook/preview'
import { batchingHint } from './catalog/batching'
import { creationTipHint } from './catalog/creationTip'
import { proposersHint } from './catalog/proposers'
import InlineHint from './components/InlineHint'
import LoadingTip from './components/LoadingTip'

const meta = {
  title: 'Features/Hints',
  component: InlineHint,
  decorators: [
    withMockProvider(),
    (Story) => (
      <Box maxWidth={600}>
        <Story />
      </Box>
    ),
  ],
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
} satisfies Meta<typeof InlineHint>

export default meta
type Story = StoryObj<typeof meta>

export const InlineWithCta: Story = { args: { hint: proposersHint } }

export const InlineWithoutCta: Story = { args: { hint: batchingHint } }

// Appears after the loading delay (1.5 s)
export const Loading: Story = {
  args: { hint: creationTipHint },
  render: ({ hint }) => <LoadingTip hint={hint} isLoading hasUserActed />,
}
