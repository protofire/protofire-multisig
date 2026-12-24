import { useState, type ReactElement } from 'react'
import { useRouter } from 'next/router'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import type { ParsedUrlQuery } from 'querystring'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { fireEvent, render, screen } from '@/tests/test-utils'
import { chainBuilder } from '@/tests/builders/chains'
import * as useChains from '@/hooks/useChains'
import ChangelogPage, { PAGE_SIZE } from './ChangelogPage'
import NetworkList, { getEntryNetworks } from './NetworkList'
import { CHANGELOG_ENTRIES, type ChangelogEntry } from './entries'

const entry: ChangelogEntry = { id: 'test', released: '2026-12', tag: 'Features', title: 'Title', text: 'Text' }

const replace = jest.fn()

const RoutedPage = ({ initialQuery = {} }: { initialQuery?: ParsedUrlQuery }): ReactElement => {
  const router = useRouter()
  const [query, setQuery] = useState(initialQuery)

  replace.mockImplementation(async (url: { query: Record<string, string | number> }) => {
    setQuery(Object.fromEntries(Object.entries(url.query).map(([key, value]) => [key, String(value)])))
    return true
  })

  return (
    <RouterContext.Provider value={{ ...router, pathname: '/changelog', query, replace }}>
      <ChangelogPage />
    </RouterContext.Provider>
  )
}

describe('CHANGELOG_ENTRIES', () => {
  it('has unique kebab-case ids', () => {
    const ids = CHANGELOG_ENTRIES.map((item) => item.id)

    expect(new Set(ids).size).toBe(ids.length)
    ids.forEach((id) => expect(id).toMatch(/^[a-z0-9-]+$/))
  })

  it('is sorted newest first with valid months', () => {
    const months = CHANGELOG_ENTRIES.map((item) => item.released)

    months.forEach((month) => expect(month).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/))
    expect(months).toEqual([...months].sort().reverse())
  })
})

describe('getEntryNetworks', () => {
  const withFlag = chainBuilder()
    .with({ chainId: '1', chainName: 'Ethereum', isTestnet: false, features: [FEATURES.PRIVATE_QUEUE] })
    .build()
  const testnet = chainBuilder()
    .with({ chainId: '2', chainName: 'Testnet', isTestnet: true, features: [FEATURES.PRIVATE_QUEUE] })
    .build()
  const withoutFlag = chainBuilder()
    .with({ chainId: '295', chainName: 'Hedera', isTestnet: false, features: [] })
    .build()
  const configs = [testnet, withFlag, withoutFlag]

  it('lists the networks that have the feature flag, mainnets first', () => {
    expect(getEntryNetworks({ ...entry, feature: FEATURES.PRIVATE_QUEUE }, configs)).toEqual([withFlag, testnet])
  })

  it('keeps the listed chain ids and skips an unknown id', () => {
    expect(getEntryNetworks({ ...entry, networks: ['295', '999'] }, configs)).toEqual([withoutFlag])
  })

  it('lists nothing without a flag or chain ids', () => {
    expect(getEntryNetworks(entry, configs)).toEqual([])
  })
})

describe('NetworkList', () => {
  const configs = ['Ethereum', 'Base', 'Gnosis', 'Polygon', 'Celo'].map((chainName, index) =>
    chainBuilder()
      .with({ chainId: String(index + 1), chainName, isTestnet: false, features: [FEATURES.PRIVATE_QUEUE] })
      .build(),
  )

  const sepolia = chainBuilder()
    .with({ chainId: '11155111', chainName: 'Sepolia', isTestnet: true, features: [FEATURES.PRIVATE_QUEUE] })
    .build()

  beforeEach(() => {
    jest
      .spyOn(useChains, 'default')
      .mockReturnValue({ configs: [sepolia, ...configs], error: undefined, loading: false, isRuntimeData: true })
  })

  it('shows the top networks and expands to all of them', () => {
    render(<NetworkList entry={{ ...entry, feature: FEATURES.PRIVATE_QUEUE }} />)

    expect(screen.getByText('Gnosis')).toBeInTheDocument()
    expect(screen.queryByText('Polygon')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '+3 more' }))

    expect(screen.getByText('Celo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show fewer' })).toBeInTheDocument()
  })

  it('lists the testnets in their own labelled group once they are visible', () => {
    render(<NetworkList entry={{ ...entry, feature: FEATURES.PRIVATE_QUEUE }} />)

    expect(screen.queryByText('Testnets')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '+3 more' }))

    expect(screen.getByText('Testnets')).toBeInTheDocument()
    expect(screen.getByText('Sepolia')).toBeInTheDocument()
  })

  it('keeps a short list with a testnet on one row', () => {
    render(<NetworkList entry={{ ...entry, networks: ['1', '11155111'] }} />)

    expect(screen.getByText('Sepolia')).toBeInTheDocument()
    expect(screen.queryByText('Testnets')).not.toBeInTheDocument()
  })

  it('renders nothing when no network matches', () => {
    render(<NetworkList entry={entry} />)

    expect(screen.queryByText('Supported networks')).not.toBeInTheDocument()
  })
})

describe('ChangelogPage', () => {
  const getTitles = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
  const titles = CHANGELOG_ENTRIES.filter((item) => item.tag === 'Features').map((item) => item.title)

  beforeEach(() => {
    replace.mockClear()
    window.location.hash = ''
    Element.prototype.scrollIntoView = jest.fn()
    window.scrollTo = jest.fn()
  })

  it('shows one page of entries at a time', () => {
    render(<RoutedPage />)

    expect(getTitles()).toEqual(titles.slice(0, PAGE_SIZE))

    fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }))

    expect(getTitles()).toEqual(titles.slice(PAGE_SIZE, PAGE_SIZE * 2))
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0 })
  })

  it('opens the page of the entry in the URL hash', () => {
    const last = CHANGELOG_ENTRIES[CHANGELOG_ENTRIES.length - 1]
    window.location.hash = last.id
    render(<RoutedPage />)

    expect(screen.getByRole('heading', { name: last.title })).toBeInTheDocument()
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })

  it('scrolls to a linked entry outside the default filter', () => {
    const fixed = CHANGELOG_ENTRIES.find((item) => item.tag === 'Fixes')!
    window.location.hash = fixed.id
    render(<RoutedPage />)

    expect(screen.getByRole('heading', { name: fixed.title })).toBeInTheDocument()
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('groups entries under a month heading', () => {
    window.location.hash = 'safenet-staking'
    render(<RoutedPage />)

    expect(screen.getByRole('heading', { name: 'September 2026' })).toBeInTheDocument()
  })

  it('returns to the first page when the filter changes', () => {
    render(<RoutedPage />)

    fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'All' }))

    expect(getTitles()).toEqual(CHANGELOG_ENTRIES.slice(0, PAGE_SIZE).map((item) => item.title))
  })

  it('reads the filter and page from the URL', () => {
    render(<RoutedPage initialQuery={{ tag: 'all', page: '2' }} />)

    expect(getTitles()).toEqual(CHANGELOG_ENTRIES.slice(PAGE_SIZE, PAGE_SIZE * 2).map((item) => item.title))
  })

  it('shows the default filter for an unknown tag in the URL', () => {
    render(<RoutedPage initialQuery={{ tag: 'nope' }} />)

    expect(getTitles()).toEqual(titles.slice(0, PAGE_SIZE))
  })

  it('shows the last page for a page beyond the end in the URL', () => {
    render(<RoutedPage initialQuery={{ page: '999' }} />)

    expect(getTitles()).toContain(titles[titles.length - 1])
  })

  it('writes the filter and page to the URL and keeps other params', () => {
    render(<RoutedPage initialQuery={{ safe: 'eth:0x1' }} />)

    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }))

    expect(replace).toHaveBeenLastCalledWith(
      { pathname: '/changelog', query: { safe: 'eth:0x1', tag: 'all', page: 2 } },
      undefined,
      { shallow: true },
    )
  })

  it('leaves the defaults out of the URL', () => {
    render(<RoutedPage initialQuery={{ tag: 'all', page: '2' }} />)

    fireEvent.click(screen.getByRole('button', { name: 'Features' }))

    expect(replace).toHaveBeenLastCalledWith({ pathname: '/changelog', query: {} }, undefined, { shallow: true })
  })

  it('filters by tag', () => {
    render(<RoutedPage />)

    fireEvent.click(screen.getByRole('button', { name: 'Fixes' }))

    const fixed = CHANGELOG_ENTRIES.filter((item) => item.tag === 'Fixes')
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(fixed.length)
  })
})
