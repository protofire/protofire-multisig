import type { ReactElement } from 'react'
import { Divider } from '@mui/material'
import ExternalLink from '@/components/common/ExternalLink'
import { ETC_SPONSOR } from '@/config/constants.extra'
import useChainId from '@/hooks/useChainId'
import css from './styles.module.css'

const SponsoredDivider = (): ReactElement => {
  const chainId = useChainId()

  if (chainId !== ETC_SPONSOR.chainId) {
    return <Divider flexItem sx={{ borderColor: 'background.main' }} />
  }

  return (
    <div className={css.container} data-testid="sidebar-sponsor">
      <span>
        Sponsored by{' '}
        <ExternalLink href={ETC_SPONSOR.url} underline="hover" className={css.link}>
          {ETC_SPONSOR.name}
        </ExternalLink>
      </span>
    </div>
  )
}

export default SponsoredDivider
