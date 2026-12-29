// Requests review from the team member(s) with the lowest size-weighted review
// load over the lookback window. Invoked from .github/workflows/request-reviewers.yml.

const LINES_PER_STEP = 100
const MAX_WEIGHT = 5
const DAY_MS = 24 * 60 * 60 * 1000

const PRS_QUERY = `
  query($owner: String!, $repo: String!, $cursor: String) {
    repository(owner: $owner, name: $repo) {
      pullRequests(first: 50, after: $cursor, orderBy: { field: CREATED_AT, direction: DESC }) {
        pageInfo { hasNextPage endCursor }
        nodes {
          number
          createdAt
          additions
          deletions
          author { __typename login }
          reviews(first: 100) { nodes { author { login } } }
          timelineItems(first: 100, itemTypes: [REVIEW_REQUESTED_EVENT, REVIEW_REQUEST_REMOVED_EVENT]) {
            nodes {
              __typename
              ... on ReviewRequestedEvent { requestedReviewer { ... on User { login } } }
              ... on ReviewRequestRemovedEvent { requestedReviewer { ... on User { login } } }
            }
          }
        }
      }
    }
  }`

const norm = (login) => (login || '').trim().replace(/^@/, '').toLowerCase()

const isBot = (user) => !!user && (user.__typename === 'Bot' || /\[bot\]$/i.test(user.login))

const parseIntOr = (value, fallback) => Math.max(1, parseInt(value || '', 10) || fallback)

// 1 for a trivial PR, ~2 at 100 lines, ~3 at 300, ~4 at 700, capped so huge
// upstream syncs / lockfile churn don't dominate the balance.
const weightOf = ({ additions, deletions }) =>
  Math.min(MAX_WEIGHT, 1 + Math.log2(1 + (additions + deletions) / LINES_PER_STEP))

// A member "owns" a review if they are still requested or actually submitted a review.
// The PR author is dropped: their replies in review threads are recorded as reviews.
const reviewersOf = (node) => {
  const reviewers = new Set()
  for (const event of node.timelineItems.nodes) {
    const login = norm(event.requestedReviewer?.login)
    if (!login) continue
    if (event.__typename === 'ReviewRequestedEvent') reviewers.add(login)
    else reviewers.delete(login)
  }
  node.reviews.nodes.forEach((review) => review.author && reviewers.add(norm(review.author.login)))
  reviewers.delete(norm(node.author?.login))
  return reviewers
}

const fetchRecentPrs = async (github, { owner, repo, since, excludeNumber }) => {
  const prs = []
  let cursor = null
  while (true) {
    const { repository } = await github.graphql(PRS_QUERY, { owner, repo, cursor })
    const page = repository.pullRequests
    for (const node of page.nodes) {
      if (new Date(node.createdAt) < since) return prs
      if (node.number !== excludeNumber && !isBot(node.author)) prs.push(node)
    }
    if (!page.pageInfo.hasNextPage) return prs
    cursor = page.pageInfo.endCursor
  }
}

const computeStats = (team, prs) => {
  const stats = Object.fromEntries(team.map((member) => [member, { load: 0, prs: 0 }]))
  for (const node of prs) {
    const weight = weightOf(node)
    for (const login of reviewersOf(node)) {
      if (!stats[login]) continue
      stats[login].load += weight
      stats[login].prs += 1
    }
  }
  return stats
}

const pickReviewers = ({ team, stats, author, count }) =>
  team
    .filter((member) => member !== author)
    .map((member) => ({ login: member, ...stats[member], tiebreak: Math.random() }))
    .sort((a, b) => a.load - b.load || a.prs - b.prs || a.tiebreak - b.tiebreak)
    .slice(0, count)
    .map((candidate) => candidate.login)

const statusOf = (member, { author, chosen }) => {
  if (member === author) return 'author'
  return chosen.includes(member) ? '✅ assigned' : ''
}

const writeSummary = (core, { team, stats, days, scanned, ...ctx }) =>
  core.summary
    .addHeading(`Review load over the last ${days} days (${scanned} PRs scanned)`, 3)
    .addTable([
      ['Member', 'Weighted load', 'PRs', 'Status'].map((data) => ({ data, header: true })),
      ...team.map((m) => [m, stats[m].load.toFixed(2), String(stats[m].prs), statusOf(m, ctx)]),
    ])
    .write()

module.exports = async ({ github, context, core }) => {
  const { owner, repo } = context.repo
  const pr = context.payload.pull_request

  const team = [...new Set((process.env.REVIEWERS || '').split(',').map(norm).filter(Boolean))]
  if (team.length === 0) {
    core.setFailed('PR_REVIEWERS repository variable is not set')
    return
  }

  const count = parseIntOr(process.env.COUNT, 1)
  const days = parseIntOr(process.env.LOOKBACK_DAYS, 30)
  const author = norm(pr.user.login)

  const since = new Date(Date.now() - days * DAY_MS)
  const prs = await fetchRecentPrs(github, { owner, repo, since, excludeNumber: pr.number })
  const stats = computeStats(team, prs)
  const chosen = pickReviewers({ team, stats, author, count })

  await writeSummary(core, { team, stats, days, scanned: prs.length, author, chosen })

  if (chosen.length === 0) {
    core.info('No eligible reviewers')
    return
  }

  await github.rest.pulls.requestReviewers({ owner, repo, pull_number: pr.number, reviewers: chosen })
  core.info(`Requested review from: ${chosen.join(', ')}`)
}
