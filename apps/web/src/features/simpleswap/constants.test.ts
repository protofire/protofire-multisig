import { SIMPLESWAP_BRIDGE_WIDGET_ID, SIMPLESWAP_SWAP_WIDGET_ID } from '@/config/constants.extra'
import { buildSimpleSwapWidgetUrl, getSimpleSwapWidgetUrl } from './constants'

const WIDGET_ID = 'a8c5c511-2bda-487e-9981-b95027092d9e'

describe('buildSimpleSwapWidgetUrl', () => {
  it('appends the widget id to a base URL with a trailing slash', () => {
    expect(buildSimpleSwapWidgetUrl('https://simpleswap.io/widget/', WIDGET_ID)).toBe(
      `https://simpleswap.io/widget/${WIDGET_ID}`,
    )
  })

  it('adds the missing slash to a base URL without a trailing slash', () => {
    expect(buildSimpleSwapWidgetUrl('https://simpleswap.io/widget', WIDGET_ID)).toBe(
      `https://simpleswap.io/widget/${WIDGET_ID}`,
    )
  })

  it('collapses repeated trailing slashes', () => {
    expect(buildSimpleSwapWidgetUrl('https://simpleswap.io/widget//', WIDGET_ID)).toBe(
      `https://simpleswap.io/widget/${WIDGET_ID}`,
    )
  })
})

describe('getSimpleSwapWidgetUrl', () => {
  it('uses the widget id for each mode', () => {
    expect(getSimpleSwapWidgetUrl('swap')).toBe(`https://simpleswap.io/widget/${SIMPLESWAP_SWAP_WIDGET_ID}`)
    expect(getSimpleSwapWidgetUrl('bridge')).toBe(`https://simpleswap.io/widget/${SIMPLESWAP_BRIDGE_WIDGET_ID}`)
  })
})
