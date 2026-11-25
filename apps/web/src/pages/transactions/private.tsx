import type { NextPage } from 'next'
import Head from 'next/head'
import { Box, CircularProgress, Typography } from '@mui/material'
import { BRAND_NAME } from '@/config/constants'
import { PRIVATE_QUEUE_UNAVAILABLE, PrivateQueueFeature } from '@/features/private-queue'
import { useLoadFeature } from '@/features/__core__'
import useChains from '@/hooks/useChains'

const PrivateTransactionPage: NextPage = () => {
  const privateQueue = useLoadFeature(PrivateQueueFeature)
  // The build-time chain configs may lack the flag: tell it is off only once the runtime configs are in
  const { isRuntimeData } = useChains()
  const isUnavailable = privateQueue.$isDisabled && isRuntimeData

  return (
    <>
      <Head>
        <title>{`${BRAND_NAME} – Private transaction`}</title>
      </Head>

      <main>
        <Typography variant="h3" fontWeight={700} pt={1} mb={3}>
          Private transaction
        </Typography>

        {isUnavailable ? (
          <Typography textAlign="center" my={3}>
            {PRIVATE_QUEUE_UNAVAILABLE}
          </Typography>
        ) : privateQueue.$isReady ? (
          <privateQueue.PrivateTxDetails />
        ) : (
          <Box display="flex" justifyContent="center" my={3}>
            <CircularProgress size={32} />
          </Box>
        )}
      </main>
    </>
  )
}

export default PrivateTransactionPage
