import { useEffect, useState, type ReactElement } from 'react'
import NextLink from 'next/link'
import { useRouter } from 'next/router'
import groupBy from 'lodash/groupBy'
import omit from 'lodash/omit'
import type { ParsedUrlQuery } from 'querystring'
import { Box, Button, Chip, Paper, Stack, Typography } from '@mui/material'
import InfiniteScroll from '@/components/common/InfiniteScroll'
import { CHANGELOG_ENTRIES, CHANGELOG_TAGS, type ChangelogEntry } from './entries'
import NetworkList from './NetworkList'
import TagChip from './TagChip'

const FILTERS = ['All', ...CHANGELOG_TAGS] as const
type Filter = (typeof FILTERS)[number]
const DEFAULT_FILTER: Filter = 'All'
export const BATCH_SIZE = 6

const toSlug = (filter: Filter): string => filter.toLowerCase()

const first = (value?: string | string[]): string | undefined => (Array.isArray(value) ? value[0] : value)

const parseFilter = (value?: string): Filter => FILTERS.find((filter) => toSlug(filter) === value) ?? DEFAULT_FILTER

type Range = { from?: string; to?: string }

const getEntries = (filter: Filter, { from, to }: Range): ChangelogEntry[] =>
  CHANGELOG_ENTRIES.filter(
    ({ tag, released }) =>
      (filter === 'All' || tag === filter) && (!from || released >= from) && (!to || released <= to),
  )

const formatMonth = (released: string): string =>
  new Date(`${released}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

const EntryCard = ({ entry }: { entry: ChangelogEntry }): ReactElement => {
  const { demo: Demo, image, note, cta } = entry

  return (
    <Paper
      id={entry.id}
      elevation={0}
      sx={{ p: { xs: 2, sm: 3.5 }, display: 'flex', flexDirection: 'column', gap: 1.75 }}
    >
      <TagChip tag={entry.tag} />
      <Typography variant="h2">{entry.title}</Typography>
      <Typography>{entry.text}</Typography>

      <NetworkList entry={entry} />

      {Demo && <Demo />}
      {image && (
        <Box
          component="img"
          src={image.src}
          alt={image.alt}
          loading="lazy"
          sx={{
            display: 'block',
            width: '100%',
            height: 'auto',
            aspectRatio: `${image.width} / ${image.height}`,
            borderRadius: 1,
            border: 1,
            borderColor: 'border.light',
          }}
        />
      )}

      {note && (
        <Typography variant="body2" sx={{ color: 'text.primary', opacity: 0.7 }}>
          {note}
        </Typography>
      )}

      {cta && (
        <Button component={NextLink} href={cta.href} variant="contained" sx={{ alignSelf: 'flex-start' }}>
          {cta.label}
        </Button>
      )}
    </Paper>
  )
}

const ChangelogPage = (): ReactElement => {
  const router = useRouter()
  const [linked, setLinked] = useState<ChangelogEntry>()
  const [revealed, setRevealed] = useState(BATCH_SIZE)

  const filter = linked ? DEFAULT_FILTER : parseFilter(first(router.query.tag))
  const range: Range = linked ? {} : { from: first(router.query.from), to: first(router.query.to) }
  const entries = getEntries(filter, range)
  const shown = Math.max(revealed, linked ? entries.indexOf(linked) + 1 : 0)
  const months = Object.entries(groupBy(entries.slice(0, shown), 'released'))

  const setQuery = (query: ParsedUrlQuery) => {
    setLinked(undefined)
    setRevealed(BATCH_SIZE)
    window.scrollTo({ top: 0 })
    router.replace({ pathname: router.pathname, query }, undefined, { shallow: true })
  }

  const setFilter = (nextFilter: Filter) =>
    setQuery({
      ...omit(router.query, 'tag'),
      ...(nextFilter !== DEFAULT_FILTER && { tag: toSlug(nextFilter) }),
    })

  const clearFilters = () => setQuery(omit(router.query, ['tag', 'from', 'to']))

  useEffect(() => {
    setLinked(CHANGELOG_ENTRIES.find((entry) => entry.id === window.location.hash.slice(1)))
  }, [])

  useEffect(() => {
    if (linked) document.getElementById(linked.id)?.scrollIntoView()
  }, [linked])

  return (
    <Stack gap={3} sx={{ maxWidth: 760, mx: 'auto', px: { xs: 2, sm: 4 }, py: 3 }}>
      <Typography variant="h1">Changelog</Typography>

      <Stack direction="row" flexWrap="wrap" gap={1}>
        {FILTERS.map((tag) => (
          <Chip
            key={tag}
            label={tag}
            clickable
            aria-pressed={filter === tag}
            color={filter === tag ? 'primary' : 'default'}
            onClick={() => setFilter(tag)}
          />
        ))}
        {(range.from || range.to) && (
          <Button size="small" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </Stack>

      {entries.length === 0 && <Typography color="text.secondary">No entries for this period.</Typography>}

      {months.map(([released, monthEntries]) => (
        <Stack key={released} component="section" gap={2}>
          <Typography variant="h4" fontWeight={700} mt={1}>
            {formatMonth(released)}
          </Typography>
          {monthEntries.map((entry) => (
            <EntryCard key={entry.id} entry={entry} />
          ))}
        </Stack>
      ))}

      {shown < entries.length && <InfiniteScroll key={shown} onLoadMore={() => setRevealed(shown + BATCH_SIZE)} />}
    </Stack>
  )
}

export default ChangelogPage
