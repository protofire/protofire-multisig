import type { Meta, StoryObj } from '@storybook/react'
import { mswLoader } from 'msw-storybook-addon'
import { createMockStory } from '@/stories/mocks'
import {
  buildStoryRecord,
  storyPrivateQueueState,
  storyRpcHandler,
  withStoryReadOnlyProvider,
} from '../../testing/storyFixtures'
import PrivateQueueSection from './index'

const meta = {
  title: 'Features/PrivateQueue/PrivateQueueSection',
  component: PrivateQueueSection,
  loaders: [mswLoader],
  tags: ['autodocs'],
} satisfies Meta<typeof PrivateQueueSection>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = (() => {
  const setup = createMockStory({ scenario: 'efSafe', store: { privateQueue: storyPrivateQueueState([]) } })
  return { parameters: { ...setup.parameters }, decorators: [setup.decorator] }
})()

export const WithTransactions: Story = (() => {
  const setup = createMockStory({
    scenario: 'efSafe',
    store: { privateQueue: storyPrivateQueueState([buildStoryRecord(1, 3), buildStoryRecord(2, 4)]) },
  })
  return { parameters: { ...setup.parameters }, decorators: [setup.decorator] }
})()

export const WithBulkExecute: Story = (() => {
  const setup = createMockStory({
    scenario: 'efSafe',
    wallet: 'owner',
    handlers: [storyRpcHandler],
    store: { privateQueue: storyPrivateQueueState([buildStoryRecord(2, 3), buildStoryRecord(2, 4)]) },
  })
  return { parameters: { ...setup.parameters }, decorators: [withStoryReadOnlyProvider, setup.decorator] }
})()
