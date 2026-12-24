import {
  SIMPLESWAP_BRIDGE_WIDGET_ID,
  SIMPLESWAP_SWAP_WIDGET_ID,
  SIMPLESWAP_WIDGET_BASE_URL,
} from '@/config/constants.extra'
import { FEATURES } from '@safe-global/utils/utils/chains'
import type { SimpleSwapMode } from './types'

export const SIMPLESWAP_FEATURE_FLAGS: Record<SimpleSwapMode, FEATURES> = {
  swap: FEATURES.SIMPLESWAP_SWAP,
  bridge: FEATURES.SIMPLESWAP_BRIDGE,
}

const SIMPLESWAP_WIDGET_IDS: Record<SimpleSwapMode, string> = {
  swap: SIMPLESWAP_SWAP_WIDGET_ID,
  bridge: SIMPLESWAP_BRIDGE_WIDGET_ID,
}

export const buildSimpleSwapWidgetUrl = (baseUrl: string, widgetId: string): string =>
  `${baseUrl.replace(/\/+$/, '')}/${widgetId}`

export const getSimpleSwapWidgetUrl = (mode: SimpleSwapMode): string =>
  buildSimpleSwapWidgetUrl(SIMPLESWAP_WIDGET_BASE_URL, SIMPLESWAP_WIDGET_IDS[mode])

export const SIMPLESWAP_WIDGET_HEIGHT = 392
export const SIMPLESWAP_WIDGET_MAX_WIDTH = 528
// onLoad also fires when the frame shows an error page, so this only detects hangs (known limitation)
export const SIMPLESWAP_LOAD_TIMEOUT_MS = 20_000

export const SIMPLESWAP_IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox'

export const SIMPLESWAP_EXPIRY_WARNING =
  "SimpleSwap doesn't create a Safe transaction: owners sign a separate transfer to the deposit address. Keep the default floating rate if signing may take a while, as a locked fixed rate can expire in 10 minutes. Late deposits are reviewed manually by SimpleSwap support."

export const SIMPLESWAP_DISCLAIMER_NOTE =
  "On Tron you can also use SimpleSwap, a third-party exchange service with its own terms, privacy policy and refund rules. Its use is at your own risk and subject to SimpleSwap's terms."

export const SIMPLESWAP_UNAVAILABLE_MESSAGE = 'SimpleSwap is unavailable right now. Showing LI.FI.'
