import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import ProviderSwitch from './index'
import { SwapProvider } from '../../types'

const meta = {
  title: 'Features/SimpleSwap/ProviderSwitch',
  component: ProviderSwitch,
  parameters: {
    layout: 'padded',
  },
  tags: ['autodocs'],
} satisfies Meta<typeof ProviderSwitch>

export default meta
type Story = StoryObj<typeof meta>

const InteractiveSwitch = ({ initial }: { initial: SwapProvider }) => {
  const [value, setValue] = useState(initial)
  return <ProviderSwitch value={value} onChange={setValue} />
}

export const Default: Story = {
  args: { value: SwapProvider.LIFI, onChange: () => {} },
  render: () => <InteractiveSwitch initial={SwapProvider.LIFI} />,
}

export const SimpleSwapSelected: Story = {
  args: { value: SwapProvider.SIMPLESWAP, onChange: () => {} },
  render: () => <InteractiveSwitch initial={SwapProvider.SIMPLESWAP} />,
}
