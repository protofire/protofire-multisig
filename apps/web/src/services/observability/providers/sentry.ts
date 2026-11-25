import type { ILogger, IObservabilityProvider } from '../types'
import * as Sentry from '@sentry/react'
import type { Breadcrumb, Event } from '@sentry/react'
import { SENTRY_DSN } from '@/config/constants'
import { stripUrlFragment } from '@/utils/url'
import { isEgressGuardActive } from '../egressGuardStatus'
import packageJson from '../../../../package.json'

const isSentryEnabled = Boolean(SENTRY_DSN)

const BREADCRUMB_URL_KEYS = ['from', 'to', 'url'] as const

const scrubQueryString = (request: NonNullable<Event['request']>): void => {
  const query = request.query_string
  if (!query) return
  const appUrl = typeof query !== 'string' && !Array.isArray(query) ? (query as Record<string, unknown>).appUrl : ''
  if (appUrl) {
    request.query_string = { appUrl: appUrl as string }
  } else {
    delete request.query_string
  }
}

const scrubBreadcrumb = ({ data }: Breadcrumb): void => {
  if (!data) return
  BREADCRUMB_URL_KEYS.forEach((key) => {
    if (typeof data[key] === 'string') data[key] = stripUrlFragment(data[key])
  })
}

export const scrubSentryEvent = <T extends Event>(event: T): T => {
  const { request } = event
  if (request) {
    scrubQueryString(request)
    if (request.url) request.url = stripUrlFragment(request.url)
  }
  event.breadcrumbs?.forEach(scrubBreadcrumb)
  return event
}

type TransportOptions = Parameters<typeof Sentry.makeFetchTransport>[0]

// Captured before any observability SDK init wraps window.fetch (Datadog and Sentry instrument fetch in init)
const nativeFetch = typeof window === 'undefined' ? undefined : window.fetch.bind(window)

/**
 * Sends through the current window.fetch only while the private queue egress guard is installed, so that the guard
 * can inspect envelopes. Otherwise uses the fetch captured at module load, keeping Sentry requests out of other
 * fetch instrumentation (e.g. Datadog).
 */
const routingFetch: typeof fetch = (input, init) =>
  isEgressGuardActive() || !nativeFetch ? window.fetch(input, init) : nativeFetch(input, init)

export const sentryTransport = (options: TransportOptions): ReturnType<typeof Sentry.makeFetchTransport> =>
  Sentry.makeFetchTransport(options, routingFetch)

export class SentryProvider implements IObservabilityProvider {
  readonly name = 'Sentry'
  private isInitialized = false

  async init(): Promise<void> {
    const isClient = typeof window !== 'undefined'
    if (!isClient || !isSentryEnabled || this.isInitialized) {
      return
    }

    try {
      Sentry.init({
        dsn: SENTRY_DSN,
        release: `safe-wallet-web@${packageJson.version}`,
        sampleRate: 0.1,
        ignoreErrors: [
          'Internal JSON-RPC error',
          'JsonRpcEngine',
          'Non-Error promise rejection captured with keys: code',
        ],
        beforeSend: scrubSentryEvent,
        transport: sentryTransport,
      })

      this.isInitialized = true
    } catch (error) {
      console.warn('Failed to initialize Sentry:', error)
    }
  }

  getLogger(): ILogger {
    return {
      info: (message: string, context?: Record<string, unknown>) => {
        if (this.isInitialized) {
          Sentry.captureMessage(message, {
            level: 'info',
            extra: context,
          })
        }
      },
      warn: (message: string, context?: Record<string, unknown>) => {
        if (this.isInitialized) {
          Sentry.captureMessage(message, {
            level: 'warning',
            extra: context,
          })
        }
      },
      error: (message: string, context?: Record<string, unknown>) => {
        if (this.isInitialized) {
          Sentry.captureMessage(message, {
            level: 'error',
            extra: context,
          })
        }
      },
      debug: (message: string, context?: Record<string, unknown>) => {
        if (this.isInitialized) {
          Sentry.captureMessage(message, {
            level: 'debug',
            extra: context,
          })
        }
      },
    }
  }

  captureException(error: Error, context?: Record<string, unknown>): void {
    if (this.isInitialized) {
      Sentry.captureException(error, {
        extra: context,
      })
    }
  }
}
