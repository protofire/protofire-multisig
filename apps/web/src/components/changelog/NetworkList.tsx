import { useState, type ReactElement, type ReactNode } from 'react'
import partition from 'lodash/partition'
import { Button, Chip, Stack, Typography } from '@mui/material'
import type { Chain } from '@safe-global/store/gateway/AUTO_GENERATED/chains'
import { hasFeature } from '@safe-global/utils/utils/chains'
import useChains from '@/hooks/useChains'
import { ChainLogo } from '@/components/common/ChainIndicator'
import { NETWORK_GROUP } from '@/components/common/NetworkSelector/utils'
import type { ChangelogEntry } from './entries'

const TOP_NETWORKS = 3

export const getEntryNetworks = ({ feature, networks = [] }: ChangelogEntry, configs: Chain[]): Chain[] => {
  const supported = configs.filter((chain) => (feature ? hasFeature(chain, feature) : networks.includes(chain.chainId)))
  const [mainnets, testnets] = partition(supported, (chain) => !chain.isTestnet)

  return [...mainnets, ...testnets]
}

const NetworkGroup = ({
  label,
  chains,
  children,
}: {
  label: string
  chains: Chain[]
  children?: ReactNode
}): ReactElement => (
  <Stack direction="row" flexWrap="wrap" alignItems="center" gap={0.75}>
    <Typography variant="body2" fontWeight={700}>
      {label}
    </Typography>
    {chains.map((chain) => (
      <Chip
        key={chain.chainId}
        icon={<ChainLogo chain={chain} size={16} />}
        label={chain.chainName}
        size="small"
        sx={{ pl: 0.5 }}
      />
    ))}
    {children}
  </Stack>
)

const NetworkList = ({ entry }: { entry: ChangelogEntry }): ReactElement | null => {
  const { configs } = useChains()
  const [expanded, setExpanded] = useState(false)
  const chains = getEntryNetworks(entry, configs)

  if (chains.length === 0) return null

  const hiddenCount = chains.length - TOP_NETWORKS
  const visible = expanded ? chains : chains.slice(0, TOP_NETWORKS)
  const [mainnets, testnets] = partition(visible, (chain) => !chain.isTestnet)
  const isGrouped = visible.length > TOP_NETWORKS && mainnets.length > 0 && testnets.length > 0
  const toggle = hiddenCount > 0 && (
    <Button size="small" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
      {expanded ? 'Show fewer' : `+${hiddenCount} more`}
    </Button>
  )

  return (
    <Stack gap={1.5}>
      <NetworkGroup label="Supported networks" chains={isGrouped ? mainnets : visible}>
        {!isGrouped && toggle}
      </NetworkGroup>
      {isGrouped && (
        <NetworkGroup label={NETWORK_GROUP.testnets} chains={testnets}>
          {toggle}
        </NetworkGroup>
      )}
    </Stack>
  )
}

export default NetworkList
