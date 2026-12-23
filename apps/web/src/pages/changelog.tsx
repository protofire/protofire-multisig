import type { NextPage } from 'next'
import Head from 'next/head'
import { BRAND_NAME } from '@/config/constants'
import ChangelogPage from '@/components/changelog/ChangelogPage'

const Changelog: NextPage = () => (
  <>
    <Head>
      <title>{`${BRAND_NAME} – Changelog`}</title>
    </Head>

    <main>
      <ChangelogPage />
    </main>
  </>
)

export default Changelog
