import type { Event } from '@sentry/react'
import type * as SentryModule from '@sentry/react'
import type { EventEnvelope } from '@sentry/types'
import type * as ConstantsModule from '@/config/constants'
import { SentryProvider, scrubSentryEvent } from '../sentry'

describe('SentryProvider', () => {
  it('should have correct name', () => {
    const provider = new SentryProvider()
    expect(provider.name).toBe('Sentry')
  })

  it('should not throw when initializing', async () => {
    const provider = new SentryProvider()
    await expect(provider.init()).resolves.not.toThrow()
  })

  it('should return logger with all methods', () => {
    const provider = new SentryProvider()
    const logger = provider.getLogger()

    expect(logger).toBeDefined()
    expect(typeof logger.info).toBe('function')
    expect(typeof logger.warn).toBe('function')
    expect(typeof logger.error).toBe('function')
    expect(typeof logger.debug).toBe('function')
  })

  it('should not throw when calling logger methods before initialization', () => {
    const provider = new SentryProvider()
    const logger = provider.getLogger()

    expect(() => logger.info('test')).not.toThrow()
    expect(() => logger.warn('test')).not.toThrow()
    expect(() => logger.error('test')).not.toThrow()
    expect(() => logger.debug('test')).not.toThrow()
  })

  it('should not throw when calling captureException before initialization', () => {
    const provider = new SentryProvider()
    const error = new Error('test error')

    expect(() => provider.captureException(error)).not.toThrow()
  })

  it('should handle logger methods with context', () => {
    const provider = new SentryProvider()
    const logger = provider.getLogger()
    const context = { key: 'value' }

    expect(() => logger.info('test', context)).not.toThrow()
    expect(() => logger.warn('test', context)).not.toThrow()
    expect(() => logger.error('test', context)).not.toThrow()
    expect(() => logger.debug('test', context)).not.toThrow()
  })

  it('should handle captureException with context', () => {
    const provider = new SentryProvider()
    const error = new Error('test error')
    const context = { componentStack: 'test' }

    expect(() => provider.captureException(error, context)).not.toThrow()
  })

  it('should handle multiple initializations gracefully', async () => {
    const provider = new SentryProvider()
    await expect(provider.init()).resolves.not.toThrow()
    await expect(provider.init()).resolves.not.toThrow()
  })
})

describe('scrubSentryEvent', () => {
  it('strips the URL fragment from the request and breadcrumbs', () => {
    const event: Event = {
      request: { url: 'https://app.example.com/private-queue/import?chain=eth#v1.secret' },
      breadcrumbs: [
        { category: 'navigation', data: { from: '/home#v1.secret', to: '/private-queue/import#v1.secret' } },
        { category: 'fetch', data: { url: 'https://cgw.example.com/v1/chains#v1.secret', method: 'GET' } },
        { category: 'console', message: 'no data' },
      ],
    }

    const scrubbed = scrubSentryEvent(event)

    expect(scrubbed.request?.url).toBe('https://app.example.com/private-queue/import?chain=eth')
    expect(scrubbed.breadcrumbs?.[0].data).toEqual({ from: '/home', to: '/private-queue/import' })
    expect(scrubbed.breadcrumbs?.[1].data).toEqual({ url: 'https://cgw.example.com/v1/chains', method: 'GET' })
    expect(JSON.stringify(scrubbed)).not.toContain('v1.secret')
  })

  it('keeps only the appUrl query parameter', () => {
    const withAppUrl = scrubSentryEvent({ request: { query_string: { appUrl: 'https://app', other: 'x' } } })
    expect(withAppUrl.request?.query_string).toEqual({ appUrl: 'https://app' })

    const withoutAppUrl = scrubSentryEvent({ request: { query_string: 'other=x' } })
    expect(withoutAppUrl.request?.query_string).toBeUndefined()
  })
})

describe('SentryProvider when enabled', () => {
  type SentryModuleType = typeof SentryModule
  type InitOptions = { beforeSend?: unknown; transport?: SentryModuleType['makeFetchTransport'] }

  const SENTRY_URL = 'https://sentry.example.com/api/1/envelope/'

  beforeEach(() => {
    jest.resetModules()
    jest.doMock('@/config/constants', () => ({
      ...jest.requireActual<typeof ConstantsModule>('@/config/constants'),
      SENTRY_DSN: 'https://key@sentry.example.com/1',
    }))
    jest.doMock('@sentry/react', () => ({
      ...jest.requireActual<SentryModuleType>('@sentry/react'),
      init: jest.fn(),
    }))
  })

  afterEach(() => {
    jest.dontMock('@/config/constants')
    jest.dontMock('@sentry/react')
  })

  const initAndGetOptions = async () => {
    const { SentryProvider: EnabledProvider, scrubSentryEvent: scrub } = await import('../sentry')
    const { init } = await import('@sentry/react')
    await new EnabledProvider().init()
    const options = (init as jest.Mock).mock.calls.at(-1)?.[0] as InitOptions
    return { options, scrub }
  }

  it('wires the scrubber as beforeSend', async () => {
    const { options, scrub } = await initAndGetOptions()

    expect(options.beforeSend).toBe(scrub)
  })

  const envelope: EventEnvelope = [
    { event_id: 'abc', sent_at: new Date(0).toISOString() },
    [[{ type: 'event' }, { message: 'boom' }]],
  ]

  // The page fetch stands for a later wrapper, e.g. Datadog instrumenting fetch in its init
  const createTransportWithFetches = async () => {
    const originalFetch = window.fetch
    const nativeFetch = jest.fn(async () => new Response('', { status: 200 }))
    const pageFetch = jest.fn(async () => new Response('', { status: 200 }))

    window.fetch = nativeFetch
    await import('../sentry')
    window.fetch = pageFetch
    const { options } = await initAndGetOptions()
    const { setEgressGuardActive } = await import('../../egressGuardStatus')
    const transport = options.transport?.({ url: SENTRY_URL, recordDroppedEvent: jest.fn() })

    const restore = () => {
      window.fetch = originalFetch
      setEgressGuardActive(false)
    }
    return { transport, nativeFetch, pageFetch, setEgressGuardActive, restore }
  }

  it('sends envelopes through the fetch captured at module load while no egress guard is installed', async () => {
    const { transport, nativeFetch, pageFetch, restore } = await createTransportWithFetches()

    try {
      await transport?.send(envelope)
    } finally {
      restore()
    }

    expect(nativeFetch).toHaveBeenCalledWith(SENTRY_URL, expect.objectContaining({ method: 'POST' }))
    expect(pageFetch).not.toHaveBeenCalled()
  })

  it('sends envelopes through the window.fetch current at send time while the egress guard is installed', async () => {
    const { transport, nativeFetch, pageFetch, setEgressGuardActive, restore } = await createTransportWithFetches()

    try {
      setEgressGuardActive(true)
      await transport?.send(envelope)
    } finally {
      restore()
    }

    expect(pageFetch).toHaveBeenCalledWith(SENTRY_URL, expect.objectContaining({ method: 'POST' }))
    expect(nativeFetch).not.toHaveBeenCalled()
  })
})
