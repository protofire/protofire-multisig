import type { ReactElement } from 'react'
import { Chip, type Theme } from '@mui/material'
import { TAG_LABELS, type ChangelogTag } from './entries'

const accent = (theme: Theme): string =>
  theme.palette.mode === 'dark' ? theme.palette.primary.main : theme.palette.secondary.main

const TagChip = ({ tag }: { tag: ChangelogTag }): ReactElement => (
  <Chip
    label={TAG_LABELS[tag]}
    size="small"
    sx={{
      alignSelf: 'flex-start',
      fontWeight: 700,
      ...(tag === 'Features' && { backgroundColor: accent, color: 'static.main' }),
    }}
  />
)

export default TagChip
