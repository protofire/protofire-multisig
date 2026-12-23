import { useEffect, useState, type ReactElement } from 'react'
import { Box, Button, CircularProgress, Stack, SvgIcon, Typography } from '@mui/material'
import SearchIcon from '@/public/images/common/search.svg'
import CheckIcon from '@/public/images/common/check.svg'

const LOOKUP_MS = 1000
const BRAND = 'static.textBrand'

type Status = 'idle' | 'loading' | 'done'

const ClearSigningDemo = (): ReactElement => {
  const [status, setStatus] = useState<Status>('idle')
  const isDone = status === 'done'
  const isLoading = status === 'loading'

  useEffect(() => {
    if (!isLoading) return

    const timer = setTimeout(() => setStatus('done'), LOOKUP_MS)
    return () => clearTimeout(timer)
  }, [isLoading])

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
      <Stack gap={1} sx={{ p: 2, borderRadius: 1, backgroundColor: 'background.main' }}>
        <Typography variant="overline" color="text.secondary">
          Raw transaction
        </Typography>
        <Typography variant="body2" sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}>
          0x00a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48000000000000…
        </Typography>
      </Stack>

      <Stack
        gap={1}
        justifyContent={isDone ? 'flex-start' : 'center'}
        alignItems={isDone ? 'stretch' : 'center'}
        sx={{ p: 2, borderRadius: 1, backgroundColor: 'static.main', color: 'static.primary' }}
      >
        {isDone ? (
          <>
            <Stack direction="row" alignItems="center" gap={0.5} sx={{ color: BRAND }}>
              <SvgIcon component={CheckIcon} inheritViewBox sx={{ height: 16, width: 16 }} />
              <Typography variant="overline">ERC-7730 descriptor found</Typography>
            </Stack>
            <Typography fontWeight={700}>Swap 1.5 ETH for at least 1,481 USDC</Typography>
          </>
        ) : (
          <Button
            variant="contained"
            disabled={isLoading}
            onClick={() => setStatus('loading')}
            startIcon={
              isLoading ? (
                <CircularProgress size={16} color="inherit" />
              ) : (
                <SvgIcon component={SearchIcon} inheritViewBox sx={{ height: 16, width: 16 }} />
              )
            }
            sx={{
              backgroundColor: BRAND,
              color: 'static.main',
              '&:hover': { backgroundColor: BRAND },
              '&.Mui-disabled': { backgroundColor: BRAND, color: 'static.main', opacity: 0.7 },
            }}
          >
            {isLoading ? 'Looking up' : 'ERC-7730 lookup'}
          </Button>
        )}
      </Stack>
    </Box>
  )
}

export default ClearSigningDemo
