import type { Meta, StoryObj } from '@storybook/react'
import { mswLoader } from 'msw-storybook-addon'
import { SafeShieldProvider } from '@/features/safe-shield/SafeShieldContext'
import { createMockStory } from '@/stories/mocks'
import { usePrivateSignerGate } from '../../hooks/usePrivateSignerGate'
import PrivateSignerNotices from './index'

const PrivateSignerNoticesWithGate = () => <PrivateSignerNotices gate={usePrivateSignerGate()} />

const meta = {
  title: 'Features/PrivateQueue/PrivateSignerNotices',
  component: PrivateSignerNoticesWithGate,
  loaders: [mswLoader],
  tags: ['autodocs'],
} satisfies Meta<typeof PrivateSignerNoticesWithGate>

export default meta
type Story = StoryObj<typeof meta>

export const NonOwner: Story = (() => {
  const setup = createMockStory({ scenario: 'efSafe', wallet: 'nonOwner', layout: 'paper' })
  return {
    parameters: { ...setup.parameters },
    decorators: [
      (Story) => (
        <SafeShieldProvider isDisabled>
          <Story />
        </SafeShieldProvider>
      ),
      setup.decorator,
    ],
  }
})()
