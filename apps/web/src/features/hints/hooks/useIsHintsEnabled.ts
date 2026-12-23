import { useHasFeature } from '@/hooks/useChains'
import { IS_PRODUCTION } from '@/config/constants'
import useLocalStorage from '@/services/local-storage/useLocalStorage'
import { FEATURES } from '@safe-global/utils/utils/chains'

export const HINTS_DEV_OVERRIDE_KEY = 'featureHintsDevOverride'

/**
 * The dev-only override that forces hints on without the config service.
 * Always `false` in production builds.
 */
export const useHintsDevOverride = (): [boolean, (isOn: boolean) => void] => {
  const [override, setOverride] = useLocalStorage<boolean>(HINTS_DEV_OVERRIDE_KEY)
  return [!IS_PRODUCTION && override === true, setOverride]
}

/**
 * Master switch for in-app feature hints. Follows the chain's FEATURE_HINTS flag.
 * Outside production builds, setting localStorage `SAFE_v2__featureHintsDevOverride` to `true`
 * enables it without the config service. Returns `undefined` while chain configs load.
 */
export const useIsHintsEnabled = (): boolean | undefined => {
  const hasFlag = useHasFeature(FEATURES.FEATURE_HINTS)
  const [isOverridden] = useHintsDevOverride()

  return isOverridden || hasFlag
}
