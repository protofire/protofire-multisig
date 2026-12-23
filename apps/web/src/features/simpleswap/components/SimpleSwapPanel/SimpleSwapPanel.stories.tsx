import type { Meta, StoryObj } from '@storybook/react'
import { withMockProvider } from '@/storybook/preview'
import SimpleSwapPanel from './index'

/**
 * The panel embeds the external SimpleSwap widget iframe, so snapshots are disabled
 * to keep Chromatic independent of a third-party page.
 */
const meta = {
  title: 'Features/SimpleSwap/SimpleSwapPanel',
  component: SimpleSwapPanel,
  decorators: [withMockProvider()],
  parameters: {
    layout: 'padded',
    chromatic: { disableSnapshot: true },
  },
  tags: ['autodocs'],
} satisfies Meta<typeof SimpleSwapPanel>

export default meta
type Story = StoryObj<typeof meta>

export const Swap: Story = {
  args: { mode: 'swap' },
}

export const Bridge: Story = {
  args: { mode: 'bridge' },
}
