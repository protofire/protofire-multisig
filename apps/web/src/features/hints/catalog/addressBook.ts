import { AppRoutes } from '@/config/routes'
import { HintPlacement, type Hint } from '../types'

export const addressBookHint: Hint = {
  id: 'address-book',
  surface: 'inline',
  placement: HintPlacement.QUEUE,
  priority: 5,
  isEligible: ({ addressBookCount }) => addressBookCount === 0,
  isSuppressed: ({ addressBookCount }) => addressBookCount > 0,
  title: 'Name the addresses you use',
  body: 'Add contacts to your address book so you see names instead of raw addresses when reviewing transactions.',
  cta: { label: 'Open address book', href: AppRoutes.addressBook },
}
