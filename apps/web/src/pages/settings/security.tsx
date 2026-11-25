import type { NextPage } from 'next'
import Head from 'next/head'
import { Box } from '@mui/material'

import SettingsHeader from '@/components/settings/SettingsHeader'
import SecurityLogin from '@/components/settings/SecurityLogin'
import { BRAND_NAME } from '@/config/constants'
import { PrivateQueueFeature } from '@/features/private-queue'
import { useLoadFeature } from '@/features/__core__'

const SecurityPage: NextPage = () => {
  const { PrivateQueueSettings, $isReady: isPrivateQueueReady } = useLoadFeature(PrivateQueueFeature)

  return (
    <>
      <Head>
        <title>{`${BRAND_NAME} – Settings – Security`}</title>
      </Head>

      <SettingsHeader />

      <main>
        <SecurityLogin />

        {isPrivateQueueReady && (
          <Box mt={2}>
            <PrivateQueueSettings />
          </Box>
        )}
      </main>
    </>
  )
}

export default SecurityPage
