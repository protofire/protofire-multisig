import type { ReactElement } from 'react'
import { Accordion, AccordionDetails, AccordionSummary, Box, Typography } from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'

const HELP_ITEMS = [
  'Private transactions are not sent to Safe servers. Each owner keeps them only in their own browser.',
  'A link is a snapshot: it holds the transaction and the signatures collected when it was created. It does not update.',
  'Send the link to the next owner. They import it, sign and share their new link.',
  'Your copy does not change when a co-owner signs. To add their signature, import the newest link from them.',
  'Once enough owners have signed, any owner can execute. The owner who gives the last signature can sign and execute at once.',
]

const PrivateLinksHelp = ({ defaultExpanded = false }: { defaultExpanded?: boolean }): ReactElement => (
  <Accordion defaultExpanded={defaultExpanded} disableGutters data-testid="private-links-help">
    <AccordionSummary expandIcon={<ExpandMoreIcon />}>
      <Typography variant="body2" fontWeight={700}>
        How private links work
      </Typography>
    </AccordionSummary>
    <AccordionDetails>
      <Box component="ul" sx={{ m: 0, pl: 2.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
        {HELP_ITEMS.map((item) => (
          <Typography key={item} component="li" variant="body2">
            {item}
          </Typography>
        ))}
      </Box>
    </AccordionDetails>
  </Accordion>
)

export default PrivateLinksHelp
