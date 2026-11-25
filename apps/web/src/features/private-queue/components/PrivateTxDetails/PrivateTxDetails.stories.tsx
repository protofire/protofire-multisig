import type { Meta, StoryObj } from '@storybook/react'
import { mswLoader } from 'msw-storybook-addon'
import { createMockStory } from '@/stories/mocks'
import {
  buildStoryRecord,
  storyPrivateQueueState,
  storyRpcHandler,
  withStoryReadOnlyProvider,
} from '../../testing/storyFixtures'
import PrivateTxDetails from './index'

const meta = {
  title: 'Features/PrivateQueue/PrivateTxDetails',
  component: PrivateTxDetails,
  loaders: [mswLoader],
  tags: ['autodocs'],
} satisfies Meta<typeof PrivateTxDetails>

export default meta
type Story = StoryObj<typeof meta>

const detailsStory = (signerCount: number): Story => {
  const record = buildStoryRecord(signerCount)
  const setup = createMockStory({
    scenario: 'efSafe',
    wallet: 'owner',
    layout: 'paper',
    pathname: '/transactions/private',
    query: { id: record.safeTxHash },
    handlers: [storyRpcHandler],
    store: { privateQueue: storyPrivateQueueState([record]) },
  })
  return { parameters: { ...setup.parameters }, decorators: [withStoryReadOnlyProvider, setup.decorator] }
}

export const AwaitingSignatures: Story = detailsStory(1)

export const ReadyToExecute: Story = detailsStory(2)
