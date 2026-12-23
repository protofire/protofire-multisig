import { readFileSync } from 'fs'
import path from 'path'
import { render, screen } from '@/tests/test-utils'
import HintCard from '.'

const LIGHTBULB_SVG = path.resolve(__dirname, '../../../../../public/images/common/lightbulb.svg')

describe('HintCard', () => {
  it('renders the icon, title and body', () => {
    render(<HintCard testId="hint-card" title="Tip title" body="Tip body" />)

    const card = screen.getByTestId('hint-card')
    expect(card.querySelector('svg, mock-icon')).toBeInTheDocument()
    expect(screen.getByText('Tip title')).toBeInTheDocument()
    expect(screen.getByText('Tip body')).toBeInTheDocument()
  })

  // SVGR runs without svgo, so ids are not made unique. The sidebar renders the same icon and is
  // hidden (visibility: hidden) while a tx flow is open: a url(#id) reference would resolve to the
  // hidden copy and clip the icon away on the execution screen.
  it('uses an icon without id references', () => {
    const svg = readFileSync(LIGHTBULB_SVG, 'utf8')

    expect(svg).not.toMatch(/url\(#/)
    expect(svg).not.toMatch(/\sid="/)
  })
})
