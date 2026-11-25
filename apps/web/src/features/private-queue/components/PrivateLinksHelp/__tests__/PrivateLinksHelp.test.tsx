import { fireEvent, render, screen } from '@/tests/test-utils'
import PrivateLinksHelp from '../index'

const STALE_COPY_HINT =
  'Your copy does not change when a co-owner signs. To add their signature, import the newest link from them.'

describe('PrivateLinksHelp', () => {
  it('is collapsed by default and explains the links when expanded', () => {
    render(<PrivateLinksHelp />)

    const summary = screen.getByRole('button', { name: 'How private links work' })
    expect(summary).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(summary)

    expect(summary).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(STALE_COPY_HINT)).toBeVisible()
  })

  it('can start expanded', () => {
    render(<PrivateLinksHelp defaultExpanded />)

    expect(screen.getByRole('button', { name: 'How private links work' })).toHaveAttribute('aria-expanded', 'true')
  })
})
