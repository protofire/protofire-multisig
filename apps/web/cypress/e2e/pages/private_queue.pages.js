import { ethers } from 'ethers'
import * as constants from '../../support/constants'
import * as createtx from './create_tx.pages'

const importPrivateTx = '[data-testid="import-private-tx"]'
const privateTxDetails = '[data-testid="private-tx-details"]'
const privateTxReview = '[data-testid="private-tx-review"]'
const privateTxSignature = '[data-testid="private-tx-signature"]'
const shareLinkDialog = '[data-testid="share-link-dialog"]'

const signAndCreateLinkStr = 'Sign and create link'
const signStr = 'Sign'
const shareLinkLabelStr = 'Share link'
const validSignatureStr = 'Valid'
const turnOnStr = 'Turn on'
export const awaitingSignaturesStr = 'Awaiting signatures'

const privateTxPath = '/transactions/private'
const importPath = '/private-queue/import'

const ANALYTICS_HOST_PATTERN = /google-analytics|googletagmanager|mixpanel|datadoghq|sentry/i
const PRIVATE_ENDPOINT_PATTERN = /\/(propose|preview)(\/|\?|$)|\/estimations|\/security\//i
const LINK_TOKEN_CONSTANT_PREFIX = 'v1.H4sIAAAAAAAA'
const LINK_TOKEN_SECRET_LENGTH = 64
const QUIET_PERIOD_MS = 2500
const ANALYTICS_ENV_VARS = [
  'NEXT_PUBLIC_PROD_GA_TRACKING_ID',
  'NEXT_PUBLIC_TEST_GA_TRACKING_ID',
  'NEXT_PUBLIC_PROD_MIXPANEL_TOKEN',
  'NEXT_PUBLIC_STAGING_MIXPANEL_TOKEN',
  'NEXT_PUBLIC_SENTRY_DSN',
  'NEXT_PUBLIC_DATADOG_CLIENT_TOKEN',
  'NEXT_PUBLIC_DATADOG_RUM_CLIENT_TOKEN',
]

// ---------- JSON-RPC mock of a fictitious Safe ----------

const SAFE_ABI = new ethers.Interface([
  'function VERSION() view returns (string)',
  'function getOwners() view returns (address[])',
  'function getThreshold() view returns (uint256)',
  'function nonce() view returns (uint256)',
  'function getChainId() view returns (uint256)',
  'function isOwner(address owner) view returns (bool)',
  'function isModuleEnabled(address module) view returns (bool)',
  'function domainSeparator() view returns (bytes32)',
  'function getModulesPaginated(address start, uint256 pageSize) view returns (address[] array, address next)',
  'function getStorageAt(uint256 offset, uint256 length) view returns (bytes)',
  'function getTransactionHash(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, uint256 _nonce) view returns (bytes32)',
])

const ERC20_ABI = new ethers.Interface([
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function balanceOf(address owner) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function transfer(address to, uint256 amount) returns (bool)',
])

const MULTICALL3_ABI = new ethers.Interface([
  'function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[] returnData)',
])
const MULTICALL3_ADDRESS = '0xcA11bde05977b3631167028862bE2a173976CA11'

const SAFE_TX_TYPES = {
  SafeTx: [
    { name: 'to', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'data', type: 'bytes' },
    { name: 'operation', type: 'uint8' },
    { name: 'safeTxGas', type: 'uint256' },
    { name: 'baseGas', type: 'uint256' },
    { name: 'gasPrice', type: 'uint256' },
    { name: 'gasToken', type: 'address' },
    { name: 'refundReceiver', type: 'address' },
    { name: 'nonce', type: 'uint256' },
  ],
}

const SENTINEL_ADDRESS = '0x0000000000000000000000000000000000000001'
const ZERO_WORD = ethers.zeroPadValue('0x', 32)
const CONTRACT_CODE = '0x6080604052'
const BLOCK_NUMBER = '0x100'
const GAS_PRICE = '0x3b9aca00'

const sameAddress = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase()

const domainOf = (safe) => ({ chainId: safe.chainId, verifyingContract: safe.address })

const safeTxHashOf = (safe, args) =>
  ethers.TypedDataEncoder.hash(domainOf(safe), SAFE_TX_TYPES, {
    to: args[0],
    value: args[1],
    data: args[2],
    operation: args[3],
    safeTxGas: args[4],
    baseGas: args[5],
    gasPrice: args[6],
    gasToken: args[7],
    refundReceiver: args[8],
    nonce: args[9],
  })

const safeCallResults = (safe, fn, args) => ({
  VERSION: () => [safe.version],
  getOwners: () => [safe.owners.map(({ address }) => address)],
  getThreshold: () => [safe.threshold],
  nonce: () => [safe.nonce],
  getChainId: () => [safe.chainId],
  isOwner: () => [safe.owners.some(({ address }) => sameAddress(address, args[0]))],
  isModuleEnabled: () => [false],
  domainSeparator: () => [ethers.TypedDataEncoder.hashDomain(domainOf(safe))],
  getModulesPaginated: () => [[], SENTINEL_ADDRESS],
  getStorageAt: () => [ethers.zeroPadValue('0x', 32 * Number(args[1]))],
  getTransactionHash: () => [safeTxHashOf(safe, args)],
})

const tokenCallResults = (safe) => ({
  name: () => [safe.token.name],
  symbol: () => [safe.token.symbol],
  decimals: () => [safe.token.decimals],
  balanceOf: () => [safe.token.balance],
  allowance: () => [0],
})

const encodeCall = (abi, getResults, data) => {
  const fn = abi.getFunction(data.slice(0, 10))
  const result = fn && getResults(fn.name, abi.decodeFunctionData(fn, data))
  return result ? abi.encodeFunctionResult(fn, result) : undefined
}

const answerMulticall = (safe, data) => {
  const [calls] = MULTICALL3_ABI.decodeFunctionData('aggregate3', data)
  const results = calls.map(([target, , callData]) => {
    const returnData = answerCall(safe, { to: target, data: callData })
    return [returnData !== '0x', returnData]
  })
  return MULTICALL3_ABI.encodeFunctionResult('aggregate3', [results])
}

const answerCall = (safe, { to, data = '0x' }) => {
  if (sameAddress(to, MULTICALL3_ADDRESS)) return answerMulticall(safe, data)
  const result = sameAddress(to, safe.address)
    ? encodeCall(SAFE_ABI, (name, args) => safeCallResults(safe, name, args)[name]?.(), data)
    : sameAddress(to, safe.token.address)
      ? encodeCall(ERC20_ABI, (name) => tokenCallResults(safe)[name]?.(), data)
      : undefined
  return result ?? '0x'
}

// Owners and the recipient are EOAs; any other address (Safe, singleton, MultiSend, token…) has code
const isContract = (safe, address) =>
  ![...safe.owners.map((owner) => owner.address), safe.recipient].some((eoa) => sameAddress(eoa, address))

const block = {
  number: BLOCK_NUMBER,
  hash: ethers.zeroPadValue('0x01', 32),
  parentHash: ZERO_WORD,
  timestamp: '0x6553f100',
  gasLimit: '0x1c9c380',
  gasUsed: '0x0',
  baseFeePerGas: GAS_PRICE,
  miner: ethers.ZeroAddress,
  extraData: '0x',
  difficulty: '0x0',
  nonce: '0x0000000000000000',
  transactions: [],
}

const rpcAnswers = (safe) => ({
  eth_chainId: () => ethers.toBeHex(BigInt(safe.chainId)),
  net_version: () => safe.chainId,
  eth_blockNumber: () => BLOCK_NUMBER,
  eth_getBlockByNumber: () => block,
  eth_gasPrice: () => GAS_PRICE,
  eth_maxPriorityFeePerGas: () => GAS_PRICE,
  eth_feeHistory: () => ({ oldestBlock: BLOCK_NUMBER, baseFeePerGas: [GAS_PRICE, GAS_PRICE], gasUsedRatio: [0.5] }),
  eth_estimateGas: () => '0x30d40',
  eth_getBalance: () => '0x0',
  eth_accounts: () => [],
  eth_getTransactionCount: () => '0x0',
  eth_getCode: ([address]) => (isContract(safe, address) ? CONTRACT_CODE : '0x'),
  eth_getStorageAt: ([address, slot]) =>
    sameAddress(address, safe.address) && BigInt(slot) === 0n ? ethers.zeroPadValue(safe.singleton, 32) : ZERO_WORD,
  eth_call: ([call]) => answerCall(safe, call),
})

const answerRpc = (safe, { id, method, params = [] }) => {
  const answer = rpcAnswers(safe)[method]
  if (!answer) {
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method ${method} is not mocked` } }
  }
  return { jsonrpc: '2.0', id, result: answer(params) }
}

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
}

const parseBody = (body) => (typeof body === 'string' ? JSON.parse(body) : body)

/**
 * Serves the JSON-RPC reads of the fictitious Safe from the custom RPC and from the chain RPC
 * (the private key wallet talks to the chain RPC).
 */
export function mockSafeRpc(safe) {
  ;[safe.customRpcUrl, safe.chainRpcUrl].forEach((rpcUrl) => {
    const { hostname } = new URL(rpcUrl)
    cy.intercept({ method: 'OPTIONS', hostname }, { statusCode: 204, headers: CORS_HEADERS })
    cy.intercept({ method: 'POST', hostname }, (req) => {
      const body = parseBody(req.body)
      const response = Array.isArray(body) ? body.map((item) => answerRpc(safe, item)) : answerRpc(safe, body)
      req.reply({ statusCode: 200, headers: CORS_HEADERS, body: response })
    })
  })
}

// ---------- Client gateway mocks ----------

export function mockChainsConfig() {
  cy.intercept({ method: 'GET', pathname: '/v1/chains' }, { fixture: 'private_queue/chains.json' })
}

export function mockSafeGatewayData(safe) {
  const safePath = `/v1/chains/${safe.chainId}/safes/${safe.address}`
  cy.intercept({ method: 'GET', pathname: safePath }, { fixture: 'private_queue/safe_info.json' })
  cy.intercept({ method: 'GET', pathname: `${safePath}/balances/*` }, { fixture: 'private_queue/balances.json' })
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Fails every request whose host is not one of `allowedUrls`, whatever gateway or service host the build uses.
 * Register it before the mocks that must still answer (they are matched first). Alias: `@blocked`.
 */
export function blockAllOriginsExcept(allowedUrls) {
  const allowed = allowedUrls.map((url) => escapeRegExp(new URL(url).hostname)).join('|')
  cy.intercept({ hostname: new RegExp(`^(?!(${allowed})$)`) }, { forceNetworkError: true }).as('blocked')
}

export function verifySafeInfoRequestWasBlocked(safe) {
  const safeInfoPath = `/v1/chains/${safe.chainId}/safes/${safe.address}`.toLowerCase()
  cy.get('@blocked.all').then((interceptions) => {
    const blocked = interceptions.filter(({ request }) => new URL(request.url).pathname.toLowerCase() === safeInfoPath)
    expect(blocked, 'blocked gateway requests for the Safe info').not.to.be.empty
  })
}

// ---------- Request log ----------

const bodyToText = (body) => {
  if (body === undefined || body === null) return ''
  if (typeof body === 'string') return body
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return new TextDecoder().decode(body)
  return JSON.stringify(body)
}

const safeDecode = (text) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/**
 * Records the URL, headers and body of every request leaving the browser. Register it after all mocks:
 * the last registered handler sees a request first and passes it on unchanged.
 */
export function recordRequests() {
  const requests = []
  cy.intercept({ url: '**' }, (req) => {
    const text = `${req.url}\n${JSON.stringify(req.headers)}\n${bodyToText(req.body)}`
    requests.push({ url: req.url, at: Date.now(), text: `${text}\n${safeDecode(text)}`.toLowerCase() })
  })
  return requests
}

/** Lets late async requests (analytics batches, polling) reach the log before it is scanned. */
export function waitForQuietNetwork(requests) {
  cy.wrap(requests, { timeout: 60000 }).should((list) => {
    const lastAt = list.length ? list[list.length - 1].at : 0
    expect(Date.now() - lastAt, 'ms since the last request').to.be.at.least(QUIET_PERIOD_MS)
  })
}

const toSecret = (value) => value.toLowerCase().replace(/^0x/, '')

const originOf = (url) => new URL(url).origin

const carrying = (requests, secrets) => {
  const normalized = secrets.map(toSecret)
  return requests.filter(({ text }) => normalized.some((secret) => text.includes(secret)))
}

/** A span of the link token after its constant `v1.` + gzip header prefix. */
export const linkTokenSecret = (fragment) => {
  expect(fragment.startsWith(LINK_TOKEN_CONSTANT_PREFIX), 'link token prefix').to.be.true
  return fragment
    .slice(LINK_TOKEN_CONSTANT_PREFIX.length, LINK_TOKEN_CONSTANT_PREFIX.length + LINK_TOKEN_SECRET_LENGTH)
    .toLowerCase()
}

/** The ABI word of an amount, as it appears in calldata. */
export const amountWord = (amount, decimals) =>
  ethers.zeroPadValue(ethers.toBeHex(ethers.parseUnits(amount, decimals)), 32)

export function verifyNoRequestCarries(requests, secrets, exceptUrls = []) {
  cy.wrap(requests).then(() => {
    const exceptOrigins = exceptUrls.map(originOf)
    const leaks = carrying(
      requests.filter(({ url }) => !exceptOrigins.includes(originOf(url))),
      secrets,
    ).map(({ url }) => url)
    expect(leaks, 'requests carrying private transaction data').to.be.empty
  })
}

export function verifyNoRequestToCarries(requests, targetUrl, secrets) {
  cy.wrap(requests).then(() => {
    const target = originOf(targetUrl)
    const leaks = carrying(
      requests.filter(({ url }) => originOf(url) === target),
      secrets,
    ).map(({ text }) => text.slice(0, 300))
    expect(leaks, `requests to ${target} carrying private transaction data`).to.be.empty
  })
}

/**
 * Sends one eth_call carrying `data` from the app window to the custom RPC, through the app's guarded fetch.
 * The app itself sends no private value there in these flows, so this canary is what proves that request
 * bodies reach the log and that the scan finds a private value in them.
 */
export function sendRpcCanary(rpcUrl, to, data) {
  cy.window().then((win) =>
    win.fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] }),
    }),
  )
}

/** Positive control: the scan finds a private value in requests to the given origin. */
export function verifySomeRequestToCarries(requests, targetUrl, secrets) {
  cy.wrap(requests).then(() => {
    const target = originOf(targetUrl)
    const hits = carrying(
      requests.filter(({ url }) => originOf(url) === target),
      secrets,
    )
    expect(hits, `requests to ${target} carrying a private value`).not.to.be.empty
  })
}

export function verifySafeReadThrough(requests, rpcUrl, safe) {
  cy.wrap(requests).then(() => {
    const target = originOf(rpcUrl)
    const safeCall = `"to":"${safe.address.toLowerCase()}"`
    const reads = requests.filter(
      ({ url, text }) => originOf(url) === target && text.includes('"eth_call"') && text.includes(safeCall),
    )
    expect(reads, `eth_call reads of the Safe through ${target}`).not.to.be.empty
  })
}

export function verifyPageStateCarriesNo(secret) {
  cy.window().then((win) => {
    const normalized = toSecret(secret)
    const dataLayer = JSON.stringify(win.dataLayer ?? []).toLowerCase()
    const resources = win.performance
      .getEntriesByType('resource')
      .map(({ name }) => name)
      .join('\n')
      .toLowerCase()
    expect(dataLayer.includes(normalized), 'window.dataLayer carries the link token').to.be.false
    expect(resources.includes(normalized), 'resource timing entries carry the link token').to.be.false
  })
}

export function verifyNoPrivateEndpointRequests(requests) {
  cy.wrap(requests).then(() => {
    const hits = requests.map(({ url }) => url).filter((url) => PRIVATE_ENDPOINT_PATTERN.test(new URL(url).pathname))
    expect(hits, 'requests to propose, preview, estimations or security').to.be.empty
  })
}

const configuredAnalyticsTools = () => ANALYTICS_ENV_VARS.filter((name) => !!Cypress.env(name))

/**
 * Only meaningful when the build has analytics or observability keys: without them no SDK sends anything,
 * so the check is skipped and the skip is logged instead of passing on zero requests.
 */
export function verifyAnalyticsRequestsCarryNoSecretWhenConfigured(requests, secret) {
  cy.wrap(requests).then(() => {
    const configured = configuredAnalyticsTools()
    if (configured.length === 0) {
      cy.task('log', '[private queue e2e] analytics and observability keys are not set: analytics-host check skipped')
      return
    }
    const analytics = requests.filter(({ url }) => ANALYTICS_HOST_PATTERN.test(new URL(url).hostname))
    cy.task('log', `[private queue e2e] ${configured.join(', ')} set; analytics requests: ${analytics.length}`)
    expect(
      carrying(analytics, [secret]).map(({ url }) => url),
      'analytics requests carrying the link token',
    ).to.be.empty
  })
}

// ---------- Pages ----------

export function visitImportLink(link) {
  cy.visit(`${importPath}?chain=${link.shortName}#${link.fragment}`)
}

export function verifyLocationHashIsEmpty() {
  cy.location('hash').should('eq', '')
}

export function verifyImportPageVisible() {
  cy.get(importPrivateTx, { timeout: 60000 }).should('be.visible')
}

export function verifyDetailsPageOpened(link) {
  cy.location('pathname', { timeout: 60000 }).should('eq', privateTxPath)
  cy.location('search').should('match', /[?&]id=[0-9a-f]{32}(&|$)/)
  verifyLocationCarriesNo(link.safeTxHash)
  cy.get(privateTxDetails, { timeout: 60000 }).should('be.visible')
}

export function verifyLocationCarriesNo(secret) {
  cy.location('href').then((href) => {
    expect(href.toLowerCase().includes(toSecret(secret)), 'the page URL carries a private value').to.be.false
  })
}

export function verifyTransactionStatus(status) {
  cy.get(privateTxDetails).contains(status, { timeout: 60000 }).should('be.visible')
}

export function verifyValidSignatureOf(address) {
  cy.get(privateTxSignature, { timeout: 60000 })
    .should('have.length', 1)
    .first()
    .should('contain.text', address.slice(-4))
    .and('contain.text', validSignatureStr)
}

export function verifyTransactionHash(safeTxHash) {
  cy.get(privateTxDetails).should('contain.text', safeTxHash)
}

export function clickOnTurnOnBtn() {
  cy.get(importPrivateTx).contains('button', turnOnStr, { timeout: 60000 }).should('be.enabled').click()
}

export function clickOnSignBtn() {
  cy.get(privateTxDetails)
    .contains('button', new RegExp(`^${signStr}$`))
    .should('be.enabled')
    .click()
}

export function createTokenTransfer(recipient, tokenSymbol, amount) {
  createtx.clickOnNewtransactionBtn()
  createtx.clickOnSendTokensBtn()
  createtx.typeRecipientAddress(recipient)
  createtx.clickOnTokenselectorAndSelectToken(tokenSymbol)
  createtx.setSendValue(amount)
  createtx.clickOnNextBtn()
}

export function clickOnSignAndCreateLinkBtn() {
  cy.get(privateTxReview, { timeout: 60000 })
    .contains('button', signAndCreateLinkStr, { timeout: 60000 })
    .should('be.enabled')
    .click()
}

export function getShareLink() {
  return cy
    .get(shareLinkDialog, { timeout: 60000 })
    .findByLabelText(shareLinkLabelStr)
    .should('not.have.value', '')
    .invoke('val')
}

export function getStoredPrivateTxs(safe) {
  return cy.window().then((win) => {
    const state = JSON.parse(win.localStorage.getItem(constants.localStorageKeys.SAFE_v2__privateQueue) || '{}')
    return Object.values(state.txs?.[`${safe.chainId}:${safe.address}`] ?? {})
  })
}

export const encodeTokenTransfer = (recipient, amount, decimals) =>
  ERC20_ABI.encodeFunctionData('transfer', [recipient, ethers.parseUnits(amount, decimals)])

export const linkFragment = (shareLink) => shareLink.slice(shareLink.indexOf('#') + 1)
