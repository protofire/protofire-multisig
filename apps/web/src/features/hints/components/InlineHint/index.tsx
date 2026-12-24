import { useEffect, type ReactElement } from 'react'
import NextLink from 'next/link'
import { Button } from '@mui/material'
import { useSafeQueryParam } from '@/hooks/useSafeAddressFromUrl'
import { getSnoozeUntil } from '../../engine/fatigue'
import { useHintScope } from '../../hooks/useHintScope'
import { useHintsDebugMode } from '../../hooks/useHintsDebugMode'
import { recordInlineHintShown, setHintState } from '../../services/hintStorage'
import type { Hint, HintState } from '../../types'
import HintCard from '../HintCard'

export type InlineHintProps = {
  hint: Hint
}

/**
 * An inline tip with an optional CTA, "Don't show again" and "Remind me later".
 * Rendering it counts the hint as shown for the fatigue rules (session limit + cooldown),
 * except in the debug mode.
 * Each button stores a state that hides the hint via `useHint`.
 */
const InlineHint = ({ hint }: InlineHintProps): ReactElement => {
  const scope = useHintScope()
  const safe = useSafeQueryParam()
  const [isDebug] = useHintsDebugMode()

  useEffect(() => {
    if (isDebug) return
    recordInlineHintShown(hint.id)
  }, [hint.id, isDebug])

  const close = (hintState: HintState) => setHintState(scope, hint.id, hintState)

  const onCtaClick = () => close({ status: 'done' })
  const onDismiss = () => close({ status: 'dismissed' })
  const onSnooze = () => close({ status: 'snoozed', until: getSnoozeUntil(Date.now()) })

  return (
    <HintCard
      testId="inline-hint"
      title={hint.title}
      body={hint.body}
      actions={
        <>
          {hint.cta && (
            <NextLink href={{ pathname: hint.cta.href, query: safe ? { safe } : {} }} passHref legacyBehavior>
              <Button onClick={onCtaClick} variant="contained" size="small">
                {hint.cta.label}
              </Button>
            </NextLink>
          )}

          <Button onClick={onSnooze} variant="text" size="small">
            Remind me later
          </Button>

          <Button onClick={onDismiss} variant="text" size="small">
            Don&apos;t show again
          </Button>
        </>
      }
    />
  )
}

export default InlineHint
