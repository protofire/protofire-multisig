import { useContext, type ReactElement } from 'react'
import { Button } from '@mui/material'
import CheckWallet from '@/components/common/CheckWallet'
import { TokenTransferFlow } from '@/components/tx-flow/flows'
import { TxModalContext } from '@/components/tx-flow'

const CreateTransferButton = (): ReactElement => {
  const { setTxFlow } = useContext(TxModalContext)

  const onClick = () => {
    setTxFlow(<TokenTransferFlow />)
  }

  return (
    <CheckWallet>
      {(isOk) => (
        <Button
          data-testid="simpleswap-create-transfer"
          variant="contained"
          onClick={onClick}
          disabled={!isOk}
          sx={{ width: { xs: '100%', md: 'auto' } }}
        >
          Create transfer
        </Button>
      )}
    </CheckWallet>
  )
}

export default CreateTransferButton
