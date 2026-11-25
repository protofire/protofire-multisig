import { useLayoutEffect } from 'react'
import type { NextPage } from 'next'
import Head from 'next/head'
import { Box, CircularProgress, Container, Typography } from '@mui/material'
import { BRAND_NAME } from '@/config/constants'
import { capturePrivateLinkFromLocation } from '@/config/privateLinkCapture'
import { PRIVATE_QUEUE_UNAVAILABLE, PrivateQueueFeature } from '@/features/private-queue'
import { useLoadFeature } from '@/features/__core__'
import useChains from '@/hooks/useChains'

const ImportPrivateTransactionPage: NextPage = () => {
  const privateQueue = useLoadFeature(PrivateQueueFeature)
  // The build-time chain configs may lack the flag: tell it is off only once the runtime configs are in
  const { isRuntimeData } = useChains()
  const isUnavailable = privateQueue.$isDisabled && isRuntimeData

  // Client-side navigation and a link pasted into the address bar skip the inline capture script:
  // take the link out of the URL before any effect can report it
  useLayoutEffect(() => {
    capturePrivateLinkFromLocation()
    window.addEventListener('hashchange', capturePrivateLinkFromLocation, true)
    return () => window.removeEventListener('hashchange', capturePrivateLinkFromLocation, true)
  }, [])

  return (
    <>
      <Head>
        <title>{`${BRAND_NAME} – Import private transaction`}</title>
      </Head>

      <Container maxWidth="sm" sx={{ py: 6 }}>
        {isUnavailable ? (
          <Typography textAlign="center" my={3}>
            {PRIVATE_QUEUE_UNAVAILABLE}
          </Typography>
        ) : privateQueue.$isReady ? (
          <privateQueue.ImportPrivateTx />
        ) : (
          <Box display="flex" justifyContent="center" my={3}>
            <CircularProgress size={32} />
          </Box>
        )}
      </Container>
    </>
  )
}

export default ImportPrivateTransactionPage
