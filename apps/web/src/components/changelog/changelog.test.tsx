import { useState, type ReactElement } from 'react'
import { useRouter } from 'next/router'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import type { ParsedUrlQuery } from 'querystring'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { fireEvent, render, screen } from '@/tests/test-utils'
import { chainBuilder } from '@/tests/builders/chains'
import * as useChains from '@/hooks/useChains'
import ChangelogPage, { BATCH_SIZE } from './ChangelogPage'
import NetworkList, { getEntryNetworks } from './NetworkList'
import { CHANGELOG_ENTRIES, type ChangelogEntry } from './entries'

const entry: ChangelogEntry = { id: 'test', released: '2026-12', tag: 'Features', title: 'Title', text: 'Text' }

jest.mock('./entries', () => {
  const groups: [ChangelogEntry['released'], ChangelogEntry['tag'], number][] = [
    ['2030-04', 'Features', 3],
    ['2030-04', 'Fixes', 1],
    ['2030-03', 'Features', 4],
    ['2030-03', 'Updates', 1],
    ['2030-02', 'Features', 4],
    ['2030-02', 'Fixes', 1],
    ['2030-02', 'Updates', 1],
    ['2030-01', 'Features', 3],
  ]
  const entries = groups.flatMap(([released, tag, count]) =>
    Array.from({ length: count }, (_, index): ChangelogEntry => {
      const id = `${released}-${tag.toLowerCase()}-${index}`
      return { id, released, tag, title: `Title ${id}`, text: `Text ${id}` }
    }),
  )

  return { ...jest.requireActual<object>('./entries'), CHANGELOG_ENTRIES: entries }
})

const { CHANGELOG_ENTRIES: REAL_ENTRIES } = jest.requireActual<{ CHANGELOG_ENTRIES: ChangelogEntry[] }>('./entries')

jest.mock('@/components/common/InfiniteScroll', () => ({
  __esModule: true,
  default: ({ onLoadMore }: { onLoadMore: () => void }) => <button onClick={onLoadMore}>Reveal more</button>,
}))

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
    const ids = REAL_ENTRIES.map((item) => item.id)

    expect(new Set(ids).size).toBe(ids.length)
    ids.forEach((id) => expect(id).toMatch(/^[a-z0-9-]+$/))
  })

  it('is sorted newest first with valid months', () => {
    const months = REAL_ENTRIES.map((item) => item.released)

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
  const titles = CHANGELOG_ENTRIES.map((item) => item.title)
  const featureTitles = CHANGELOG_ENTRIES.filter((item) => item.tag === 'Features').map((item) => item.title)

  beforeEach(() => {
    replace.mockClear()
    window.location.hash = ''
    Element.prototype.scrollIntoView = jest.fn()
    window.scrollTo = jest.fn()
  })

  const revealMore = () => fireEvent.click(screen.getByRole('button', { name: 'Reveal more' }))

  it('shows the first batch and reveals the rest on scroll', () => {
    render(<RoutedPage />)

    expect(getTitles()).toEqual(titles.slice(0, BATCH_SIZE))

    revealMore()

    expect(getTitles()).toEqual(titles.slice(0, BATCH_SIZE * 2))
  })

  it('stops revealing at the end of the list', () => {
    render(<RoutedPage initialQuery={{ tag: 'fixes' }} />)

    expect(screen.queryByRole('button', { name: 'Reveal more' })).not.toBeInTheDocument()
  })

  it('reveals up to the entry in the URL hash and scrolls to it', () => {
    const last = titles.length - 1
    window.location.hash = CHANGELOG_ENTRIES[last].id
    render(<RoutedPage />)

    expect(last).toBeGreaterThanOrEqual(BATCH_SIZE)
    expect(getTitles()).toEqual(titles)
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('keeps revealing after a linked entry beyond the first batch', () => {
    window.location.hash = CHANGELOG_ENTRIES[BATCH_SIZE].id
    render(<RoutedPage />)

    expect(getTitles()).toEqual(titles.slice(0, BATCH_SIZE + 1))

    revealMore()

    expect(getTitles()).toEqual(titles.slice(0, BATCH_SIZE * 2 + 1))
  })

  it('scrolls to a linked entry outside the filter in the URL', () => {
    const fixed = CHANGELOG_ENTRIES.find((item) => item.tag === 'Fixes')!
    window.location.hash = fixed.id
    render(<RoutedPage initialQuery={{ tag: 'features' }} />)

    expect(screen.getByRole('heading', { name: fixed.title })).toBeInTheDocument()
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('groups entries under a month heading', () => {
    window.location.hash = CHANGELOG_ENTRIES[CHANGELOG_ENTRIES.length - 1].id
    render(<RoutedPage />)

    expect(screen.getByRole('heading', { name: 'January 2030' })).toBeInTheDocument()
  })

  it('returns to the first batch and the top when the filter changes', () => {
    render(<RoutedPage />)

    revealMore()
    fireEvent.click(screen.getByRole('button', { name: 'Features' }))

    expect(getTitles()).toEqual(featureTitles.slice(0, BATCH_SIZE))
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0 })
  })

  it('reads the filter from the URL', () => {
    render(<RoutedPage initialQuery={{ tag: 'features' }} />)

    expect(getTitles()).toEqual(featureTitles.slice(0, BATCH_SIZE))
  })

  it('shows the default filter for an unknown tag in the URL', () => {
    render(<RoutedPage initialQuery={{ tag: 'nope' }} />)

    expect(getTitles()).toEqual(titles.slice(0, BATCH_SIZE))
  })

  it('writes the filter to the URL, and keeps other params', () => {
    render(<RoutedPage initialQuery={{ safe: 'eth:0x1' }} />)

    fireEvent.click(screen.getByRole('button', { name: 'Features' }))

    expect(replace).toHaveBeenLastCalledWith(
      { pathname: '/changelog', query: { safe: 'eth:0x1', tag: 'features' } },
      undefined,
      { shallow: true },
    )
  })

  it('leaves the default filter out of the URL', () => {
    render(<RoutedPage initialQuery={{ tag: 'features' }} />)

    fireEvent.click(screen.getByRole('button', { name: 'All' }))

    expect(replace).toHaveBeenLastCalledWith({ pathname: '/changelog', query: {} }, undefined, { shallow: true })
  })

  it('filters by tag', () => {
    render(<RoutedPage />)

    fireEvent.click(screen.getByRole('button', { name: 'Fixes' }))

    const fixed = CHANGELOG_ENTRIES.filter((item) => item.tag === 'Fixes')
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(fixed.length)
  })

  describe('date range', () => {
    const titlesIn = (from: string, to: string) =>
      CHANGELOG_ENTRIES.filter((item) => item.released >= from && item.released <= to).map((item) => item.title)

    it('reads an inclusive range from the URL', () => {
      render(<RoutedPage initialQuery={{ from: '2030-03', to: '2030-03' }} />)

      expect(getTitles()).toEqual(titlesIn('2030-03', '2030-03'))
    })

    it('accepts a single bound', () => {
      render(<RoutedPage initialQuery={{ to: '2030-01' }} />)

      expect(getTitles()).toEqual(titlesIn('0000-00', '2030-01'))
    })

    it('keeps the range in the URL when the filter changes', () => {
      render(<RoutedPage initialQuery={{ from: '2030-02', to: '2030-03' }} />)

      fireEvent.click(screen.getByRole('button', { name: 'Features' }))

      expect(replace).toHaveBeenLastCalledWith(
        { pathname: '/changelog', query: { tag: 'features', from: '2030-02', to: '2030-03' } },
        undefined,
        { shallow: true },
      )
      expect(getTitles()).toEqual(
        titlesIn('2030-02', '2030-03')
          .filter((title) => featureTitles.includes(title))
          .slice(0, BATCH_SIZE),
      )
    })

    it('clears the range and the tag and keeps other params', () => {
      render(<RoutedPage initialQuery={{ safe: 'eth:0x1', tag: 'features', from: '2030-01', to: '2030-01' }} />)

      fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))

      expect(replace).toHaveBeenLastCalledWith({ pathname: '/changelog', query: { safe: 'eth:0x1' } }, undefined, {
        shallow: true,
      })
      expect(getTitles()).toEqual(titles.slice(0, BATCH_SIZE))
      expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    })

    it('says so when no entry falls in the range', () => {
      render(<RoutedPage initialQuery={{ to: '2020-01' }} />)

      expect(screen.getByText('No entries for this period.')).toBeInTheDocument()
      expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0)
    })

    it('shows a linked entry that is outside the range', () => {
      const last = CHANGELOG_ENTRIES[CHANGELOG_ENTRIES.length - 1]
      window.location.hash = last.id
      render(<RoutedPage initialQuery={{ from: '2030-04' }} />)

      expect(screen.getByRole('heading', { name: last.title })).toBeInTheDocument()
    })
  })
})
