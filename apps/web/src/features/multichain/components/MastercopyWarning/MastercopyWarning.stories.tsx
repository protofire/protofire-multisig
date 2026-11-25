import type { Meta, StoryObj } from '@storybook/react'
import { mswLoader } from 'msw-storybook-addon'
import { ImplementationVersionState } from '@safe-global/store/gateway/types'
import { createMockStory } from '@/stories/mocks'
import type { MastercopyMigration } from '../../hooks/useMastercopyMigration'
import { InternalMastercopyWarning } from './MastercopyWarning'

const migration = (overrides: Partial<MastercopyMigration> = {}): MastercopyMigration => ({
  state: ImplementationVersionState.OUTDATED,
  action: 'update',
  isCritical: true,
  isOfficialDeployer: true,
  isSupportedVersion: true,
  latestVersion: '1.5.0',
  changelogUrl: 'https://github.com/safe-global/safe-smart-account/releases',
  isBytecodeLoading: false,
  ...overrides,
})

const setup = createMockStory({ wallet: 'owner', layout: 'paper' })

const meta = {
  title: 'Features/Multichain/MastercopyWarning',
  component: InternalMastercopyWarning,
  loaders: [mswLoader],
  parameters: { layout: 'padded', ...setup.parameters },
  decorators: [setup.decorator],
  tags: ['autodocs'],
  args: { variant: 'dashboard', isOwner: true, migration: migration() },
} satisfies Meta<typeof InternalMastercopyWarning>

export default meta
type Story = StoryObj<typeof meta>

export const DashboardUpdate: Story = {}

export const DashboardUpdateNonOwner: Story = {
  args: { isOwner: false },
}

export const SettingsUpdate: Story = {
  args: { variant: 'settings', migration: migration({ isCritical: false }) },
}

export const Migrate: Story = {
  args: { migration: migration({ state: ImplementationVersionState.UNKNOWN, action: 'migrate' }) },
}

export const Cli: Story = {
  args: { migration: migration({ state: ImplementationVersionState.UNKNOWN, action: 'cli' }) },
}

export const Redeploy: Story = {
  args: { variant: 'settings', migration: migration({ action: 'redeploy' }) },
}
