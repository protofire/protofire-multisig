import { Chip, Stack } from '@mui/material'
import CheckIcon from '@mui/icons-material/Check'
import useChains from '@/hooks/useChains'

const McpHighlights = () => {
  const { configs } = useChains()
  const highlights = [
    "Read-only: can't sign or move funds",
    'No login, no keys',
    ...(configs.length ? [`${configs.length} networks`] : []),
  ]

  return (
    <Stack direction="row" flexWrap="wrap" gap={1}>
      {highlights.map((label) => (
        <Chip key={label} icon={<CheckIcon />} label={label} size="small" variant="outlined" />
      ))}
    </Stack>
  )
}

export default McpHighlights
