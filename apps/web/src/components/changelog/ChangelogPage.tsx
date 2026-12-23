import { useEffect, useState, type ReactElement } from 'react'
import NextLink from 'next/link'
import { useRouter } from 'next/router'
import groupBy from 'lodash/groupBy'
import omit from 'lodash/omit'
import { Box, Button, Chip, Pagination, Paper, Stack, Typography } from '@mui/material'
import { CHANGELOG_ENTRIES, CHANGELOG_TAGS, type ChangelogEntry, type ChangelogTag } from './entries'
import NetworkList from './NetworkList'
import TagChip from './TagChip'

const FILTERS = ['All', ...CHANGELOG_TAGS] as const
type Filter = (typeof FILTERS)[number]
const DEFAULT_FILTER: Filter = 'Features'
export const PAGE_SIZE = 5

const toSlug = (filter: Filter): string => filter.toLowerCase()

const first = (value?: string | string[]): string | undefined => (Array.isArray(value) ? value[0] : value)

const parseFilter = (value?: string): Filter => FILTERS.find((filter) => toSlug(filter) === value) ?? DEFAULT_FILTER

const parsePage = (value: string | undefined, pageCount: number): number =>
  Math.min(Math.max(Number(value) || 1, 1), pageCount)

const byTag = (tag: ChangelogTag): ChangelogEntry[] => CHANGELOG_ENTRIES.filter((entry) => entry.tag === tag)

const getPageOf = (index: number): number => Math.floor(index / PAGE_SIZE) + 1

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

  const filter = linked ? linked.tag : parseFilter(first(router.query.tag))
  const entries = filter === 'All' ? CHANGELOG_ENTRIES : byTag(filter)
  const pageCount = Math.max(getPageOf(entries.length - 1), 1)
  const page = linked ? getPageOf(entries.indexOf(linked)) : parsePage(first(router.query.page), pageCount)
  const months = Object.entries(groupBy(entries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), 'released'))

  const setView = (nextFilter: Filter, nextPage: number) => {
    setLinked(undefined)
    router.replace(
      {
        pathname: router.pathname,
        query: {
          ...omit(router.query, ['tag', 'page']),
          ...(nextFilter !== DEFAULT_FILTER && { tag: toSlug(nextFilter) }),
          ...(nextPage > 1 && { page: nextPage }),
        },
      },
      undefined,
      { shallow: true },
    )
  }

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
            onClick={() => setView(tag, 1)}
          />
        ))}
      </Stack>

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

      {entries.length > PAGE_SIZE && (
        <Pagination
          count={pageCount}
          page={page}
          onChange={(_, value) => {
            setView(filter, value)
            window.scrollTo({ top: 0 })
          }}
          sx={{ alignSelf: 'center' }}
        />
      )}
    </Stack>
  )
}

export default ChangelogPage
