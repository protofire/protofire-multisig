import { IS_PRODUCTION } from '@/config/constants'
import useLocalStorage from '@/services/local-storage/useLocalStorage'

export const HINTS_DEBUG_MODE_KEY = 'featureHintsDebug'

/**
 * Dev-only demo mode: skips the frequency rules (dismissed / snoozed / done still apply), records no
 * shows and enables the hints debug panel.
 * Stored in localStorage `SAFE_v2__featureHintsDebug`. Always `false` in production builds.
 */
export const useHintsDebugMode = (): [boolean, (isOn: boolean) => void] => {
  const [isDebug, setIsDebug] = useLocalStorage<boolean>(HINTS_DEBUG_MODE_KEY)
  return [!IS_PRODUCTION && isDebug === true, setIsDebug]
}
