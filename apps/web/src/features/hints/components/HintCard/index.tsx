import type { ReactElement, ReactNode } from 'react'
import { Card, Stack, SvgIcon, Typography } from '@mui/material'
import LightbulbIcon from '@/public/images/common/lightbulb.svg'

type HintCardProps = {
  title: string
  body: string
  actions?: ReactNode
  testId?: string
}

const HintCard = ({ title, body, actions, testId }: HintCardProps): ReactElement => (
  <Card
    data-testid={testId}
    role="note"
    aria-label={title}
    sx={{
      p: 2,
      backgroundColor: 'info.background',
      border: '1px solid',
      borderColor: 'info.light',
    }}
  >
    <Stack direction="row" spacing={1.5} alignItems="flex-start">
      <SvgIcon component={LightbulbIcon} inheritViewBox color="info" sx={{ fontSize: 20, mt: '2px' }} />

      <Stack spacing={0.5} flex={1} minWidth={0}>
        <Typography variant="body2" fontWeight={700}>
          {title}
        </Typography>

        <Typography variant="body2" color="text.secondary">
          {body}
        </Typography>

        {actions && (
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap pt={1}>
            {actions}
          </Stack>
        )}
      </Stack>
    </Stack>
  </Card>
)

export default HintCard
