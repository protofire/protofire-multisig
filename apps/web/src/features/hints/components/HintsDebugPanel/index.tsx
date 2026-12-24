import { useMemo, useState, type ReactElement } from 'react'
import {
  Button,
  DialogActions,
  DialogContent,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import ModalDialog from '@/components/common/ModalDialog'
import { IS_PRODUCTION } from '@/config/constants'
import { HINTS } from '../../catalog'
import { getHintDebugRows, debugFatigueRules, type HintDebugRow } from '../../engine/debug'
import { useHintContext } from '../../hooks/useHintContext'
import { useHintsDebugMode } from '../../hooks/useHintsDebugMode'
import { resetHintsStorage } from '../../services/hintStorage'
import type { HintContext, HintState } from '../../types'

const formatTime = (time: number | undefined): string => (time ? new Date(time).toLocaleString() : '—')

const formatState = (state: HintState | undefined): string => {
  if (!state) return '—'
  return state.status === 'snoozed' ? `snoozed until ${formatTime(state.until)}` : state.status
}

const YesNo = ({ value, good = true }: { value: boolean; good?: boolean }): ReactElement => (
  <Typography variant="body2" color={value === good ? 'success.main' : 'error.main'}>
    {value ? 'yes' : 'no'}
  </Typography>
)

const COLUMNS = [
  'Hint',
  'Placement',
  'Priority',
  'Chain flag',
  'Eligible',
  'Suppressed',
  'Fatigue OK',
  'State',
  'Shown',
]

const HintRow = ({ row }: { row: HintDebugRow }): ReactElement => (
  <TableRow data-testid={`hints-debug-row-${row.hint.id}`}>
    <TableCell>
      {row.hint.id} ({row.hint.surface})
    </TableCell>
    <TableCell>{row.hint.placement}</TableCell>
    <TableCell>{row.hint.priority}</TableCell>
    <TableCell>
      <YesNo value={row.isFlagEnabled} />
    </TableCell>
    <TableCell>
      <YesNo value={row.isEligible} />
    </TableCell>
    <TableCell>
      <YesNo value={row.isSuppressed} good={false} />
    </TableCell>
    <TableCell>
      <YesNo value={row.passesFatigue} />
    </TableCell>
    <TableCell>{formatState(row.state)}</TableCell>
    <TableCell>
      <YesNo value={row.isSelected} />
    </TableCell>
  </TableRow>
)

const ContextSummary = ({ ctx }: { ctx: HintContext }): ReactElement => (
  <Typography variant="body2" color="text.secondary" data-testid="hints-debug-context">
    Chain {ctx.chainId} · threshold {ctx.threshold} of {ctx.ownersCount} · proposers {ctx.proposersCount ?? '—'} · Safe
    visits {ctx.visitCount ?? '—'} · txs created {ctx.txCreatedAt.length} · inline hints this session{' '}
    {ctx.sessionInlineCount} · last inline hint {formatTime(ctx.lastInlineShownAt)}
  </Typography>
)

const HintsDebugDialog = ({ onClose }: { onClose: () => void }): ReactElement => {
  const ctx = useHintContext()
  const rows = useMemo(() => getHintDebugRows(HINTS, ctx, debugFatigueRules), [ctx])

  return (
    <ModalDialog open onClose={onClose} dialogTitle="Hints debug" hideChainIndicator maxWidth="lg">
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="body2">
            While the debug mode is on, the frequency rules (first visits, session limit, cooldown, loading tip cap) are
            skipped and no shows are recorded. Dismissed, snoozed and done hints stay hidden. &quot;Fatigue OK&quot;
            shows what the real rules would decide; &quot;Shown&quot; is the hint that wins its placement now.
          </Typography>

          <ContextSummary ctx={ctx} />

          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {COLUMNS.map((column) => (
                    <TableCell key={column}>{column}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => (
                  <HintRow key={row.hint.id} row={row} />
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Stack>
      </DialogContent>

      <DialogActions>
        <Button variant="outlined" color="error" size="small" onClick={() => resetHintsStorage()}>
          Reset hint state
        </Button>
        <Button variant="contained" size="small" onClick={onClose}>
          Close
        </Button>
      </DialogActions>
    </ModalDialog>
  )
}

/**
 * Dev-only: lists every hint with its rule results and resets the stored hint state.
 * Renders nothing in production builds or when the hints debug mode is off.
 */
const HintsDebugPanel = (): ReactElement | null => {
  const [isDebug] = useHintsDebugMode()
  const [isOpen, setIsOpen] = useState(false)

  if (IS_PRODUCTION || !isDebug) return null

  return (
    <>
      <Button variant="outlined" size="small" onClick={() => setIsOpen(true)}>
        Hints debug
      </Button>

      {isOpen && <HintsDebugDialog onClose={() => setIsOpen(false)} />}
    </>
  )
}

export default HintsDebugPanel
