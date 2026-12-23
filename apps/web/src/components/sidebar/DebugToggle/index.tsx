import { type ChangeEvent, type ReactElement } from 'react'
import { Box, FormControlLabel, Switch } from '@mui/material'
import useLocalStorage from '@/services/local-storage/useLocalStorage'
import { setDarkMode } from '@/store/settingsSlice'
import { useDarkMode } from '@/hooks/useDarkMode'
import { useAppDispatch } from '@/store'
import { LS_KEY } from '@/config/gateway'
import { useLoadFeature } from '@/features/__core__'
import { HintsFeature, useHintsDebugMode, useHintsDevOverride } from '@/features/hints'

const DebugToggle = (): ReactElement => {
  const dispatch = useAppDispatch()
  const isDarkMode = useDarkMode()
  const [isHintsOverride, setIsHintsOverride] = useHintsDevOverride()
  const [isHintsDebug, setIsHintsDebug] = useHintsDebugMode()
  const { HintsDebugPanel } = useLoadFeature(HintsFeature)

  const [isProdGateway = false, setIsProdGateway] = useLocalStorage<boolean>(LS_KEY)

  const onToggleGateway = (event: ChangeEvent<HTMLInputElement>) => {
    setIsProdGateway(event.target.checked)

    setTimeout(() => {
      location.reload()
    }, 300)
  }

  return (
    <Box py={2} ml={2}>
      <FormControlLabel
        control={<Switch checked={isDarkMode} onChange={(_, checked) => dispatch(setDarkMode(checked))} />}
        label="Dark mode"
      />
      <FormControlLabel control={<Switch checked={isProdGateway} onChange={onToggleGateway} />} label="Use prod CGW" />
      <FormControlLabel
        control={<Switch checked={isHintsOverride} onChange={(_, checked) => setIsHintsOverride(checked)} />}
        label="Force hints on"
      />
      <FormControlLabel
        control={<Switch checked={isHintsDebug} onChange={(_, checked) => setIsHintsDebug(checked)} />}
        label="Hints debug"
      />
      <HintsDebugPanel />
    </Box>
  )
}

export default DebugToggle
