import type * as ConstantsModule from '@/config/constants'

interface DatadogProviderInstance {
  name: string
  init: () => Promise<void>
  getLogger: () => {
    info: (message: string, context?: Record<string, unknown>) => void
    warn: (message: string, context?: Record<string, unknown>) => void
    error: (message: string, context?: Record<string, unknown>) => void
    debug: (message: string, context?: Record<string, unknown>) => void
  }
  captureException: (error: Error, context?: Record<string, unknown>) => void
}

type DatadogProviderConstructor = new () => DatadogProviderInstance

describe('DatadogProvider', () => {
  beforeEach(() => {
    jest.resetModules()
    jest.spyOn(console, 'error').mockImplementation()
    jest.spyOn(console, 'warn').mockImplementation()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  const mockDisabledDatadogConstants = (): void => {
    jest.doMock('@/config/constants', () => {
      const actualConstants = jest.requireActual<typeof ConstantsModule>('@/config/constants')

      return {
        ...actualConstants,
        DATADOG_FORCE_ENABLE: false,
        DATADOG_CLIENT_TOKEN: '',
        DATADOG_RUM_APPLICATION_ID: '',
        DATADOG_RUM_CLIENT_TOKEN: '',
      }
    })
  }

  const importProvider = async () => {
    const { DatadogProvider } = await import('../datadog')
    return DatadogProvider as unknown as DatadogProviderConstructor
  }

  it('should have correct name', () => {
    mockDisabledDatadogConstants()
    const Provider = require('../datadog').DatadogProvider as DatadogProviderConstructor
    const provider = new Provider()
    expect(provider.name).toBe('Datadog')
  })

  it('should not throw when initializing', async () => {
    mockDisabledDatadogConstants()
    const Provider = await importProvider()
    const provider = new Provider()
    await expect(provider.init()).resolves.not.toThrow()
  })

  it('should return logger with all methods', () => {
    mockDisabledDatadogConstants()
    const Provider = require('../datadog').DatadogProvider as DatadogProviderConstructor
    const provider = new Provider()
    const logger = provider.getLogger()

    expect(logger).toBeDefined()
    expect(typeof logger.info).toBe('function')
    expect(typeof logger.warn).toBe('function')
    expect(typeof logger.error).toBe('function')
    expect(typeof logger.debug).toBe('function')
  })

  it('should not throw when calling logger methods before initialization', () => {
    mockDisabledDatadogConstants()
    const Provider = require('../datadog').DatadogProvider as DatadogProviderConstructor
    const provider = new Provider()
    const logger = provider.getLogger()

    expect(() => logger.info('test')).not.toThrow()
    expect(() => logger.warn('test')).not.toThrow()
    expect(() => logger.error('test')).not.toThrow()
    expect(() => logger.debug('test')).not.toThrow()
  })

  it('should not throw when calling captureException before initialization', () => {
    mockDisabledDatadogConstants()
    const Provider = require('../datadog').DatadogProvider as DatadogProviderConstructor
    const provider = new Provider()
    const error = new Error('test error')

    expect(() => provider.captureException(error)).not.toThrow()
  })

  it('should handle logger methods with context', () => {
    mockDisabledDatadogConstants()
    const Provider = require('../datadog').DatadogProvider as DatadogProviderConstructor
    const provider = new Provider()
    const logger = provider.getLogger()
    const context = { key: 'value' }

    expect(() => logger.info('test', context)).not.toThrow()
    expect(() => logger.warn('test', context)).not.toThrow()
    expect(() => logger.error('test', context)).not.toThrow()
    expect(() => logger.debug('test', context)).not.toThrow()
  })

  it('should handle captureException with context', () => {
    mockDisabledDatadogConstants()
    const Provider = require('../datadog').DatadogProvider as DatadogProviderConstructor
    const provider = new Provider()
    const error = new Error('test error')
    const context = { componentStack: 'test' }

    expect(() => provider.captureException(error, context)).not.toThrow()
  })
})

describe('Datadog URL fragment scrubbing', () => {
  type ScrubbableEvent = Record<string, unknown> & { view?: { url?: string; referrer?: string } }
  type InitConfig = {
    beforeSend?: (event: ScrubbableEvent, context: unknown) => boolean | void
    compressIntakeRequests?: boolean
  }

  beforeEach(() => {
    jest.resetModules()
    jest.doMock('@/config/constants', () => ({
      ...jest.requireActual<typeof ConstantsModule>('@/config/constants'),
      DATADOG_FORCE_ENABLE: true,
      DATADOG_CLIENT_TOKEN: 'client-token',
      DATADOG_RUM_APPLICATION_ID: 'app-id',
      DATADOG_RUM_CLIENT_TOKEN: 'rum-token',
    }))
  })

  afterEach(() => {
    jest.dontMock('@/config/constants')
  })

  const initAndGetBeforeSend = async (sdk: '@datadog/browser-rum' | '@datadog/browser-logs') => {
    const { DatadogProvider } = await import('../datadog')
    await new DatadogProvider().init()
    const sdkModule = await import(sdk)
    const init = ('datadogRum' in sdkModule ? sdkModule.datadogRum.init : sdkModule.datadogLogs.init) as jest.Mock
    const config = init.mock.calls.at(-1)?.[0] as InitConfig
    expect(config.beforeSend).toEqual(expect.any(Function))
    return config.beforeSend
  }

  it.each(['@datadog/browser-rum', '@datadog/browser-logs'] as const)(
    'strips the fragment from view.url and view.referrer in %s',
    async (sdk) => {
      const beforeSend = await initAndGetBeforeSend(sdk)
      const event: ScrubbableEvent = {
        view: {
          url: 'https://app.example.com/private-queue/import?chain=eth#v1.secret',
          referrer: 'https://app.example.com/home#v1.secret',
        },
      }

      expect(beforeSend?.(event, {})).not.toBe(false)
      expect(event.view).toEqual({
        url: 'https://app.example.com/private-queue/import?chain=eth',
        referrer: 'https://app.example.com/home',
      })
    },
  )

  it.each(['@datadog/browser-rum', '@datadog/browser-logs'] as const)(
    'strips the fragment from every url field, also nested ones, in %s',
    async (sdk) => {
      const beforeSend = await initAndGetBeforeSend(sdk)
      const secretUrl = 'https://app.example.com/private-queue/import?chain=eth#v1.secret'
      const cleanUrl = 'https://app.example.com/private-queue/import?chain=eth'
      const event: ScrubbableEvent = {
        type: 'resource',
        resource: { url: secretUrl, type: 'document' },
        error: { resource: { url: secretUrl } },
        http: { url: secretUrl },
        list: [{ url: secretUrl }],
        message: 'kept as is',
      }

      expect(beforeSend?.(event, {})).not.toBe(false)
      expect(event).toEqual({
        type: 'resource',
        resource: { url: cleanUrl, type: 'document' },
        error: { resource: { url: cleanUrl } },
        http: { url: cleanUrl },
        list: [{ url: cleanUrl }],
        message: 'kept as is',
      })
    },
  )

  it('keeps intake requests uncompressed so the private queue egress guard can inspect them', async () => {
    await initAndGetBeforeSend('@datadog/browser-rum')
    const { datadogRum } = await import('@datadog/browser-rum')
    const config = jest.mocked(datadogRum.init).mock.calls.at(-1)?.[0] as InitConfig

    expect(config.compressIntakeRequests).toBe(false)
  })

  it('keeps events without a view', async () => {
    const beforeSend = await initAndGetBeforeSend('@datadog/browser-logs')
    const event: ScrubbableEvent = {}

    expect(beforeSend?.(event, {})).not.toBe(false)
    expect(event).toEqual({})
  })
})
