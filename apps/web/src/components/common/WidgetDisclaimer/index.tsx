import ExternalLink from '@/components/common/ExternalLink'
import { AppRoutes } from '@/config/routes'
import { Typography } from '@mui/material'
import type { ReactNode } from 'react'

import css from './styles.module.css'

const linkSx = {
  textDecoration: 'none',
}

type WidgetDisclaimerProps = {
  widgetName: string
  extraNote?: ReactNode
}

const WidgetDisclaimer = ({ widgetName, extraNote }: WidgetDisclaimerProps) => (
  <div className={css.disclaimerContainer}>
    <div className={css.disclaimerInner}>
      <Typography mb={4} mt={4}>
        You are now accessing a third party widget.
      </Typography>

      <Typography mb={4}>
        Please note that we do not own, control, maintain or audit the {widgetName}. Use of the widget is subject to
        third party terms & conditions. We are not liable for any loss you may suffer in connection with interacting
        with the widget, which is at your own risk.
      </Typography>

      {extraNote && <Typography mb={4}>{extraNote}</Typography>}

      <Typography mb={4}>
        Our{' '}
        <ExternalLink href={AppRoutes.terms} sx={linkSx}>
          terms
        </ExternalLink>{' '}
        contain more detailed provisions binding on you relating to such third party content.
      </Typography>
      <Typography>
        By clicking &quot;continue&quot; you re-confirm to have read and understood our{' '}
        <ExternalLink href={AppRoutes.terms} sx={linkSx}>
          terms
        </ExternalLink>{' '}
        and this message, and agree to them.
      </Typography>
    </div>
  </div>
)

export default WidgetDisclaimer
