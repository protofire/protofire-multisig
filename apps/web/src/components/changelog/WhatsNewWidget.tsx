import type { ReactElement } from 'react'
import { Stack, SvgIcon, Typography } from '@mui/material'
import GiftIcon from '@/public/images/sidebar/whats-new.svg'
import { ViewAllLink, WidgetCard } from '@/components/dashboard/styled'
import { AppRoutes } from '@/config/routes'
import { CHANGELOG_ENTRIES } from './entries'
import TagChip from './TagChip'

const LATEST_COUNT = 2

const WhatsNewWidget = (): ReactElement => (
  <WidgetCard
    title="What's new"
    titleExtra={<SvgIcon component={GiftIcon} inheritViewBox fontSize="small" color="primary" />}
    viewAllUrl={AppRoutes.changelog}
    testId="whats-new-widget"
  >
    <Stack gap={1.5} sx={{ px: 1.5, pb: 1 }}>
      {CHANGELOG_ENTRIES.slice(0, LATEST_COUNT).map((entry) => (
        <Stack key={entry.id} gap={0.5} sx={{ p: 2, borderRadius: 1, backgroundColor: 'background.main' }}>
          <Stack direction="row" alignItems="center" gap={1}>
            <TagChip tag={entry.tag} />
            <Typography fontWeight={700}>{entry.title}</Typography>
          </Stack>
          <Typography
            variant="body2"
            sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
          >
            {entry.text}
          </Typography>
          <Stack direction="row">
            <ViewAllLink url={`${AppRoutes.changelog}#${entry.id}`} text="More details" />
          </Stack>
        </Stack>
      ))}
    </Stack>
  </WidgetCard>
)

export default WhatsNewWidget
