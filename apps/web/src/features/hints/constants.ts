/**
 * Fatigue and timing rules for hints. Change the numbers here only.
 */

const SECOND = 1000
const DAY = 24 * 60 * 60 * SECOND

// Inline tips
export const MAX_INLINE_HINTS_PER_SESSION = 2
export const INLINE_HINT_COOLDOWN_MS = 5 * DAY

// No tips (inline or loading) during the first N visits to a Safe
export const NO_HINTS_FIRST_SAFE_VISITS = 3

// "Remind me later"
export const HINT_SNOOZE_MS = 14 * DAY

// Loading tips (applied by the LoadingTip component)
export const LOADING_TIP_DELAY_MS = 1.5 * SECOND
export const LOADING_TIP_MIN_DISPLAY_MS = 4 * SECOND

// Loading tip rotation: a loading tip shown this many times in a Safe stops showing there, so the next tip takes its place
export const MAX_LOADING_TIP_SHOWS = 3
