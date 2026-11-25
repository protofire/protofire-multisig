import type { Meta, StoryObj } from '@storybook/react'
import { mswLoader } from 'msw-storybook-addon'
import { createMockStory } from '@/stories/mocks'
import { stashPrivateLink } from '@/config/privateLinkCapture'
import { encodePrivateTxLink } from '../../services/linkCodec'
import { buildStoryPayload, storyRpcHandler, withStoryReadOnlyProvider } from '../../testing/storyFixtures'
import ImportPrivateTx from './index'

const meta = {
  title: 'Features/PrivateQueue/ImportPrivateTx',
  component: ImportPrivateTx,
  tags: ['autodocs'],
} satisfies Meta<typeof ImportPrivateTx>

export default meta
type Story = StoryObj<typeof meta>

const importStory = (link: () => Promise<string>): Story => {
  const setup = createMockStory({
    scenario: 'efSafe',
    layout: 'paper',
    pathname: '/private-queue/import',
    query: { chain: 'eth' },
    handlers: [storyRpcHandler],
  })
  return {
    loaders: [mswLoader, async () => stashPrivateLink(await link())],
    parameters: { ...setup.parameters },
    decorators: [withStoryReadOnlyProvider, setup.decorator],
  }
}

export const TurnOnConfirmation: Story = importStory(() => encodePrivateTxLink(buildStoryPayload(1)))

export const InvalidLink: Story = importStory(async () => 'v1.not-a-valid-link')
