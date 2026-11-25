import {
  PRIVATE_LINK_CAPTURE_SCRIPT,
  capturePrivateLinkFromLocation,
  consumeCapturedPrivateLink,
  peekCapturedPrivateLink,
  stashPrivateLink,
  takePrivateLink,
} from '@/config/privateLinkCapture'

const runCaptureScript = () => {
  const script = document.createElement('script')
  script.textContent = PRIVATE_LINK_CAPTURE_SCRIPT
  document.head.appendChild(script)
  script.remove()
}

describe('privateLinkCapture', () => {
  const initialUrl = window.location.href

  afterEach(() => {
    delete window.__safePrivateLink
    window.history.replaceState(null, '', initialUrl)
  })

  it.each(['/private-queue/import', '/private-queue/import/', '/private-queue/import.html'])(
    'captures the fragment on %s and removes it from the URL',
    (path) => {
      window.history.replaceState({ keep: true }, '', `${path}?chain=eth#v1.abc`)

      runCaptureScript()

      expect(window.__safePrivateLink).toBe('v1.abc')
      expect(window.location.hash).toBe('')
      expect(window.location.search).toBe('?chain=eth')
      expect(window.location.pathname).toBe(path)
      expect(window.history.state).toEqual({ keep: true })
    },
  )

  it('does nothing on other paths', () => {
    window.history.replaceState(null, '', '/home?safe=eth:0x1#v1.abc')

    runCaptureScript()

    expect(window.__safePrivateLink).toBeUndefined()
    expect(window.location.hash).toBe('#v1.abc')
  })

  it('does nothing when the fragment is empty', () => {
    window.history.replaceState(null, '', '/private-queue/import?chain=eth#')

    runCaptureScript()

    expect(window.__safePrivateLink).toBeUndefined()
  })

  it('does not write to storage', () => {
    const setItem = jest.spyOn(Storage.prototype, 'setItem')
    window.history.replaceState(null, '', '/private-queue/import?chain=eth#v1.abc')

    runCaptureScript()

    expect(setItem).not.toHaveBeenCalled()
    setItem.mockRestore()
  })

  it('swallows errors', () => {
    window.history.replaceState(null, '', '/private-queue/import?chain=eth#v1.abc')
    const replaceState = jest.spyOn(window.history, 'replaceState').mockImplementation(() => {
      throw new Error('denied')
    })

    expect(() => new Function(PRIVATE_LINK_CAPTURE_SCRIPT)()).not.toThrow()
    expect(replaceState).toHaveBeenCalled()
    replaceState.mockRestore()
  })

  it('peek reads the token without removing it, consume reads and removes it', () => {
    window.__safePrivateLink = 'v1.token'

    expect(peekCapturedPrivateLink()).toBe('v1.token')
    expect(window.__safePrivateLink).toBe('v1.token')

    expect(consumeCapturedPrivateLink()).toBe('v1.token')
    expect(window.__safePrivateLink).toBeUndefined()
    expect(consumeCapturedPrivateLink()).toBeUndefined()
  })

  describe('capturePrivateLinkFromLocation', () => {
    it.each(['/private-queue/import', '/private-queue/import/'])(
      'moves the fragment on %s into the capture slot and removes it from the URL',
      (path) => {
        window.history.replaceState({ keep: true }, '', `${path}?chain=eth#v1.abc`)

        capturePrivateLinkFromLocation()

        expect(window.__safePrivateLink).toBe('v1.abc')
        expect(window.location.hash).toBe('')
        expect(window.location.search).toBe('?chain=eth')
        expect(window.history.state).toEqual({ keep: true })
      },
    )

    it('does nothing on other paths or without a fragment', () => {
      window.history.replaceState(null, '', '/home?safe=eth:0x1#v1.abc')
      capturePrivateLinkFromLocation()
      expect(window.__safePrivateLink).toBeUndefined()
      expect(window.location.hash).toBe('#v1.abc')

      window.history.replaceState(null, '', '/private-queue/import?chain=eth')
      capturePrivateLinkFromLocation()
      expect(window.__safePrivateLink).toBeUndefined()
    })

    it('keeps an already captured link', () => {
      window.__safePrivateLink = 'v1.first'
      window.history.replaceState(null, '', '/private-queue/import?chain=eth')

      capturePrivateLinkFromLocation()

      expect(window.__safePrivateLink).toBe('v1.first')
    })
  })

  it('stashPrivateLink puts a pasted link into the capture slot', () => {
    stashPrivateLink('{"v":1}')

    expect(consumeCapturedPrivateLink()).toBe('{"v":1}')
  })

  describe('takePrivateLink', () => {
    it('takes the captured link once', () => {
      window.__safePrivateLink = 'v1.captured'

      expect(takePrivateLink()).toBe('v1.captured')
      expect(takePrivateLink()).toBeUndefined()
    })

    it('takes the link from the URL fragment after client-side navigation and removes it', () => {
      window.history.replaceState(null, '', '/private-queue/import?chain=eth#v1.fromhash')

      expect(takePrivateLink()).toBe('v1.fromhash')
      expect(window.location.hash).toBe('')
      expect(window.__safePrivateLink).toBeUndefined()
    })
  })
})
