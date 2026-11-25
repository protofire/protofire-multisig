import type { Meta, StoryObj } from '@storybook/react'
import { fn } from '@storybook/test'
import { mswLoader } from 'msw-storybook-addon'
import { createMockStory } from '@/stories/mocks'
import { STORY_NONCE, buildStoryRecord, storyOnChainState, storyRpcHandler } from '../../testing/storyFixtures'
import PrivateBulkExecuteDialog from './index'

const setup = createMockStory({ scenario: 'efSafe', wallet: 'owner', handlers: [storyRpcHandler] })

const meta = {
  title: 'Features/PrivateQueue/PrivateBulkExecuteDialog',
  component: PrivateBulkExecuteDialog,
  loaders: [mswLoader],
  parameters: { ...setup.parameters },
  decorators: [setup.decorator],
  tags: ['autodocs'],
  args: {
    open: true,
    onClose: fn(),
    records: [buildStoryRecord(2, STORY_NONCE), buildStoryRecord(2, STORY_NONCE + 1)],
    onChainState: storyOnChainState,
    isStale: false,
  },
} satisfies Meta<typeof PrivateBulkExecuteDialog>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const ThreeTransactions: Story = {
  args: {
    records: [0, 1, 2].map((offset) => buildStoryRecord(2, STORY_NONCE + offset)),
  },
}

export const OutOfDate: Story = {
  args: { isStale: true },
}
