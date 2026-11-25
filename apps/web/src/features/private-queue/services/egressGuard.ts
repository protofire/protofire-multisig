import { FEATURES, hasFeature } from '@safe-global/utils/utils/chains'
import { apiSliceWithChainsConfig, chainsAdapter } from '@safe-global/store/gateway/chains'
import { sameAddress } from '@safe-global/utils/utils/addresses'
import { STATIC_CHAINS_REQUEST_ID_PREFIX, type RootState } from '@/store'
import { selectRpc } from '@/store/settingsSlice'
import { selectSafeInfo } from '@/store/safeInfoSlice'
import { selectQueuedTransactions } from '@/store/txQueueSlice'
import { selectTxHistory } from '@/store/txHistorySlice'
import { batchSlice } from '@/store/batchSlice'
import { decodeMultiSendData } from '@safe-global/protocol-kit/dist/src/utils'
import { isMultiSendCalldata } from '@/utils/transaction-calldata'
import { selectLinksModeSafeKeys, selectPrivateTxs } from '../store'
import { getHistorySafeTxHashes, getMultisigSafeTxHashes } from '../utils/historyHashes'
import { parseSafeKey } from '../utils/safeKey'
import { setEgressGuardActive } from '@/services/observability/egressGuardStatus'

/** A propose request matching `pattern` is allowed when its body's safeTxHash is one of `safeTxHashes`. */
export type PublicProposals = { pattern: RegExp; safeTxHashes: string[] }

export type EgressPolicy = {
  secrets: string[]
  allowedOrigins: string[]
  blockedPathPatterns: RegExp[]
  publicProposals: PublicProposals[]
}

export class PrivateQueueEgressError extends Error {
  constructor() {
    super('Request blocked to protect private transaction data')
    this.name = 'PrivateQueueEgressError'
  }
}

const BLOCKED_WARNING = '[Private queue] An outgoing request was blocked to protect private transaction data'
const MIN_SECRET_LENGTH = 8
const SELECTOR_HEX_LENGTH = 8
const LINK_TOKEN_SECRET_LENGTH = 64
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/

// ---------- Policy ----------

const toSecret = (value: string): string => value.toLowerCase().replace(/^0x/, '')

const innerCallData = (data: string): string[] => {
  if (!isMultiSendCalldata(data)) return []
  try {
    return decodeMultiSendData(data).flatMap((tx) => [tx.data, ...innerCallData(tx.data)])
  } catch {
    return []
  }
}

/** Calldata secrets, incl. MultiSend inner calls; a bare 4-byte selector is public and never a secret. */
const calldataSecrets = (data: string): string[] =>
  [data, ...innerCallData(data)].map(toSecret).filter((secret) => secret.length > SELECTOR_HEX_LENGTH)

const unique = <T>(items: T[]): T[] => [...new Set(items)]

const getOrigin = (url?: string): string[] => {
  if (!url) return []
  try {
    return [new URL(url).origin]
  } catch {
    return []
  }
}

type SafeRef = { chainId: string; safeAddress: string }

const proposePattern = ({ chainId, safeAddress }: SafeRef): RegExp =>
  new RegExp(`/chains/${chainId}/transactions/${safeAddress}/propose`, 'i')

const pathPatterns = (safe: SafeRef): RegExp[] => [
  new RegExp(`/chains/${safe.chainId}/transactions/${safe.safeAddress}/(propose|preview)`, 'i'),
  new RegExp(`/chains/${safe.chainId}/safes/${safe.safeAddress}/multisig-transactions/estimations`, 'i'),
  new RegExp(`/chains/${safe.chainId}/security/${safe.safeAddress}/`, 'i'),
]

const CHAIN_ID_RE = /^\d+$/

const isGuardableSafe = ({ chainId, safeAddress }: SafeRef): boolean =>
  CHAIN_ID_RE.test(chainId) && ADDRESS_RE.test(safeAddress)

/** Fails closed: until the runtime chain configs are loaded, every chain counts as having the private queue on. */
const hasPrivateQueueFlag = (state: RootState, chainId: string): boolean => {
  const result = apiSliceWithChainsConfig.endpoints.getChainsConfig.select()(state)
  const isRuntimeData = result.isSuccess && !result.requestId?.startsWith(STATIC_CHAINS_REQUEST_ID_PREFIX)
  if (!isRuntimeData || !result.data) return true

  const chain = chainsAdapter.getSelectors().selectById(result.data, chainId)
  return !!chain && hasFeature(chain, FEATURES.PRIVATE_QUEUE)
}

const isCurrentSafe = (state: RootState, { chainId, safeAddress }: SafeRef): boolean => {
  const safeInfo = selectSafeInfo(state).data
  return safeInfo?.chainId === chainId && sameAddress(safeInfo.address.value, safeAddress)
}

const publicQueuedHashes = (state: RootState, safe: SafeRef, privateHashes: string[]) => {
  if (!isCurrentSafe(state, safe)) return []
  const txIds = (selectQueuedTransactions(state) ?? []).map(({ transaction }) => transaction.id)
  return getMultisigSafeTxHashes(txIds, safe.safeAddress).filter((hash) => !privateHashes.includes(hash))
}

/** A private transaction in the gateway history was executed on-chain: its data is public. */
const executedHashes = (state: RootState, safes: SafeRef[]): string[] => {
  const history = selectTxHistory(state).data
  return safes.flatMap(({ safeAddress }) => getHistorySafeTxHashes(history, safeAddress))
}

const draftBatchData = (state: RootState, safes: SafeRef[]): string[] => {
  const batches = state[batchSlice.name] ?? {}
  return safes.flatMap(({ chainId, safeAddress }) =>
    Object.entries(batches[chainId] ?? {})
      .filter(([address]) => sameAddress(address, safeAddress))
      .flatMap(([, items]) => items.map(({ txData }) => txData.data)),
  )
}

const buildPathRules = (state: RootState, safes: SafeRef[], privateHashes: string[]) => {
  const guarded = safes.filter(isGuardableSafe).filter(({ chainId }) => hasPrivateQueueFlag(state, chainId))

  return {
    blockedPathPatterns: guarded.flatMap(pathPatterns),
    publicProposals: guarded
      .map((safe) => ({ pattern: proposePattern(safe), safeTxHashes: publicQueuedHashes(state, safe, privateHashes) }))
      .filter(({ safeTxHashes }) => safeTxHashes.length > 0),
  }
}

export const buildEgressPolicy = (state: RootState, capturedToken?: string): EgressPolicy => {
  const safes = selectLinksModeSafeKeys(state).map(parseSafeKey)
  const rpc = selectRpc(state)
  const executed = executedHashes(state, safes)
  const records = safes
    .flatMap(({ chainId, safeAddress }) => selectPrivateTxs(state, chainId, safeAddress))
    .filter(({ safeTxHash }) => !executed.includes(safeTxHash.toLowerCase()))
  const txSecrets = records.flatMap(({ tx, safeTxHash }) => [...calldataSecrets(tx.data), toSecret(safeTxHash)])
  const draftSecrets = draftBatchData(state, safes).flatMap(calldataSecrets)
  const tokenSecrets = capturedToken ? [capturedToken.slice(0, LINK_TOKEN_SECRET_LENGTH).toLowerCase()] : []
  const privateHashes = records.map(({ safeTxHash }) => safeTxHash.toLowerCase())

  return {
    secrets: unique([...txSecrets, ...draftSecrets, ...tokenSecrets]).filter(
      (secret) => secret.length >= MIN_SECRET_LENGTH,
    ),
    allowedOrigins: unique(safes.flatMap(({ chainId }) => getOrigin(rpc[chainId]))),
    ...buildPathRules(state, safes, privateHashes),
  }
}

// ---------- Request inspection ----------

const resolveUrl = (url: string): URL | undefined => {
  try {
    return new URL(url, window.location.href)
  } catch {
    return undefined
  }
}

const readProposedHash = (body?: string): string | undefined => {
  try {
    const { safeTxHash } = JSON.parse(body ?? '') as { safeTxHash?: unknown }
    return typeof safeTxHash === 'string' ? safeTxHash.toLowerCase() : undefined
  } catch {
    return undefined
  }
}

const isPublicProposal = (policy: EgressPolicy, href: string, body?: string): boolean => {
  const proposals = policy.publicProposals.filter(({ pattern }) => pattern.test(href))
  if (!proposals.length) return false
  const hash = readProposedHash(body)
  return !!hash && proposals.some(({ safeTxHashes }) => safeTxHashes.includes(hash))
}

const isBlockedPath = (policy: EgressPolicy, href: string, body?: string): boolean =>
  policy.blockedPathPatterns.some((pattern) => pattern.test(href)) && !isPublicProposal(policy, href, body)

const violatesPolicy = (policy: EgressPolicy, rawUrl: string, body?: string): boolean => {
  const url = resolveUrl(rawUrl)
  const href = url?.href ?? rawUrl
  if (isBlockedPath(policy, href, body)) return true
  if (url && policy.allowedOrigins.includes(url.origin)) return false
  const haystack = `${href}${body ?? ''}`.toLowerCase()
  return policy.secrets.some((secret) => haystack.includes(secret))
}

const policyGetters = new Set<{ getPolicy: () => EgressPolicy }>()

const isBlocked = (url: string, body?: string): boolean => {
  const blocked = [...policyGetters].some(({ getPolicy }) => violatesPolicy(getPolicy(), url, body))
  if (blocked) console.warn(BLOCKED_WARNING)
  return blocked
}

const formDataText = (form: FormData): string =>
  [...form.entries()].map(([key, value]) => (typeof value === 'string' ? `${key}=${value}` : key)).join('&')

/** Bodies that cannot be read synchronously (Blob, ReadableStream, Document) yield undefined: only the URL is checked. */
const readSyncBody = (body: unknown): string | undefined => {
  if (typeof body === 'string') return body
  if (body instanceof URLSearchParams) return body.toString()
  if (body instanceof FormData) return formDataText(body)
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return new TextDecoder().decode(body)
  return undefined
}

const isRequest = (input: unknown): input is Request => typeof Request !== 'undefined' && input instanceof Request

const readRequestBody = async (request: Request): Promise<string | undefined> => {
  if (!request.body) return undefined
  try {
    return await request.clone().text()
  } catch {
    return undefined
  }
}

/** ReadableStream bodies passed in `init` are not read: only the URL is checked. */
const readFetchBody = async (input: RequestInfo | URL, init?: RequestInit): Promise<string | undefined> => {
  if (init?.body != null) return init.body instanceof Blob ? init.body.text() : readSyncBody(init.body)
  return isRequest(input) ? readRequestBody(input) : undefined
}

// ---------- Patches ----------

const wrapFetch = (original: typeof fetch): typeof fetch =>
  async function guardedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const url = isRequest(input) ? input.url : String(input)
    if (isBlocked(url, await readFetchBody(input, init))) throw new PrivateQueueEgressError()
    return original.call(window, input, init)
  }

const xhrUrls = new WeakMap<XMLHttpRequest, string>()

const wrapOpen = (original: XMLHttpRequest['open']): XMLHttpRequest['open'] =>
  function guardedOpen(this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    xhrUrls.set(this, String(url))
    return Reflect.apply(original, this, [method, url, ...rest])
  }

const failXhr = (xhr: XMLHttpRequest): void => {
  setTimeout(() => {
    xhr.dispatchEvent(new ProgressEvent('error'))
    xhr.dispatchEvent(new ProgressEvent('loadend'))
  }, 0)
}

const wrapSend = (original: XMLHttpRequest['send']): XMLHttpRequest['send'] =>
  function guardedSend(this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    if (isBlocked(xhrUrls.get(this) ?? '', readSyncBody(body))) return failXhr(this)
    return Reflect.apply(original, this, [body])
  }

const wrapBeacon = (original: Navigator['sendBeacon']): Navigator['sendBeacon'] =>
  function guardedSendBeacon(url: string | URL, data?: BodyInit | null) {
    if (isBlocked(String(url), readSyncBody(data))) return false
    return original.call(navigator, url, data)
  }

const patchBeacon = (): (() => void) => {
  const original = navigator.sendBeacon
  if (typeof original !== 'function') return () => undefined
  const hadOwn = Object.prototype.hasOwnProperty.call(navigator, 'sendBeacon')
  navigator.sendBeacon = wrapBeacon(original)

  return () => {
    if (hadOwn) navigator.sendBeacon = original
    else Reflect.deleteProperty(navigator, 'sendBeacon')
  }
}

const patchGlobals = (): (() => void) => {
  const originalFetch = window.fetch
  const { open, send } = XMLHttpRequest.prototype

  window.fetch = wrapFetch(originalFetch)
  XMLHttpRequest.prototype.open = wrapOpen(open)
  XMLHttpRequest.prototype.send = wrapSend(send)
  const restoreBeacon = patchBeacon()
  setEgressGuardActive(true)

  return () => {
    window.fetch = originalFetch
    XMLHttpRequest.prototype.open = open
    XMLHttpRequest.prototype.send = send
    restoreBeacon()
    setEgressGuardActive(false)
  }
}

let restoreGlobals: (() => void) | undefined

/**
 * Patches fetch, XMLHttpRequest and sendBeacon once, however many guards are installed.
 * A request is blocked when any installed policy forbids it. The returned uninstall is idempotent.
 */
export const installEgressGuard = (getPolicy: () => EgressPolicy): (() => void) => {
  const entry = { getPolicy }
  policyGetters.add(entry)
  restoreGlobals ??= patchGlobals()

  return () => {
    if (!policyGetters.delete(entry) || policyGetters.size > 0) return
    restoreGlobals?.()
    restoreGlobals = undefined
  }
}
