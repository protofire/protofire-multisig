import { useEffect, useRef, useState } from 'react'
import { LOADING_TIP_DELAY_MS, LOADING_TIP_MIN_DISPLAY_MS } from '../../constants'

/**
 * Shows the tip only when `isActive` stays true longer than LOADING_TIP_DELAY_MS,
 * then keeps it visible for at least LOADING_TIP_MIN_DISPLAY_MS, even if `isActive` turns false earlier.
 */
export const useLoadingTipVisibility = (isActive: boolean): boolean => {
  const [isVisible, setIsVisible] = useState(false)
  const shownAt = useRef(0)

  useEffect(() => {
    if (isActive === isVisible) return

    const delay = isActive
      ? LOADING_TIP_DELAY_MS
      : Math.max(0, shownAt.current + LOADING_TIP_MIN_DISPLAY_MS - Date.now())

    const timer = setTimeout(() => {
      if (isActive) shownAt.current = Date.now()
      setIsVisible(isActive)
    }, delay)

    return () => clearTimeout(timer)
  }, [isActive, isVisible])

  return isVisible
}
