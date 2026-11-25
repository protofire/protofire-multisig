declare global {
  interface Window {
    __safePrivateLink?: string
  }
}

/**
 * Runs inline in <head> before any bundle, analytics or observability SDK, so that
 * the private transaction link fragment never reaches them.
 */
export const PRIVATE_LINK_CAPTURE_SCRIPT = String.raw`(function(){try{var p=location.pathname.replace(/\/+$/,'').replace(/\.html$/,'');if(/\/private-queue\/import$/.test(p)&&location.hash.length>1){window.__safePrivateLink=location.hash.slice(1);history.replaceState(history.state,'',location.pathname+location.search)}}catch(e){}})();`

export const peekCapturedPrivateLink = (): string | undefined =>
  typeof window === 'undefined' ? undefined : window.__safePrivateLink

export const consumeCapturedPrivateLink = (): string | undefined => {
  const token = peekCapturedPrivateLink()
  if (token !== undefined) delete window.__safePrivateLink
  return token
}

const IMPORT_PATH_PATTERN = /\/private-queue\/import$/

/**
 * Same as the inline capture script, for client-side navigation where the script does not run.
 */
export const capturePrivateLinkFromLocation = (): void => {
  if (typeof window === 'undefined') return

  const path = location.pathname.replace(/\/+$/, '').replace(/\.html$/, '')
  if (!IMPORT_PATH_PATTERN.test(path) || location.hash.length <= 1) return

  window.__safePrivateLink = location.hash.slice(1)
  history.replaceState(history.state, '', location.pathname + location.search)
}

export const stashPrivateLink = (token: string): void => {
  window.__safePrivateLink = token
}

/**
 * Takes the private link once: from the capture slot, or from the URL fragment when the page was reached
 * by client-side navigation and the fragment is still there.
 */
export const takePrivateLink = (): string | undefined => {
  capturePrivateLinkFromLocation()
  return consumeCapturedPrivateLink()
}
