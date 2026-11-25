import { fireEvent, render, screen, waitFor } from '@/tests/test-utils'
import { fakerChecksummedAddress } from '@/tests/test-utils'
import * as useChains from '@/hooks/useChains'
import { chainBuilder } from '@/tests/builders/chains'
import * as linkCodec from '../../../services/linkCodec'
import { recordToPayload } from '../../../services/privateTxActions'
import { MAX_PRIVATE_JSON_LENGTH, MAX_PRIVATE_LINK_LENGTH } from '../../../constants'
import type { PrivateTxRecord } from '../../../types'
import ShareLinkDialog from '../index'

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
const PRIVACY_TEXT =
  'Anyone with this link can see the transaction. Send it only to co-owners through a private channel.'
const LENGTH_WARNING = 'This link may be too long for some messengers. Send the .json file instead.'
const TOO_LARGE_ERROR = 'This transaction is too large for a link. Send the .json file instead.'
const ENCODE_ERROR = 'The link could not be created. Send the .json file instead.'
const NOT_SHAREABLE_ERROR = 'This transaction is too large to share.'

const signer = fakerChecksummedAddress().toLowerCase()

const record: PrivateTxRecord = {
  chainId: '1',
  safeAddress: fakerChecksummedAddress(),
  safeVersion: '1.4.1',
  safeTxHash: `0x${'ab'.repeat(32)}`,
  tx: {
    to: fakerChecksummedAddress(),
    value: '1000',
    data: '0x',
    operation: 0,
    safeTxGas: '0',
    baseGas: '0',
    gasPrice: '0',
    gasToken: ZERO_ADDRESS,
    refundReceiver: ZERO_ADDRESS,
    nonce: 7,
  },
  signatures: { [signer]: `0x${'cd'.repeat(64)}1b` },
  createdAt: 1,
}

const getLinkField = () => screen.getByRole('textbox', { name: 'Share link' }) as HTMLInputElement

describe('ShareLinkDialog', () => {
  beforeEach(() => {
    jest.spyOn(useChains, 'useChain').mockReturnValue(chainBuilder().with({ chainId: '1', shortName: 'eth' }).build())
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('shows a read-only share link with the privacy notice', async () => {
    render(<ShareLinkDialog record={record} open onClose={jest.fn()} />)

    await waitFor(() => expect(getLinkField().value).not.toBe(''))

    const link = getLinkField().value
    expect(link.startsWith('http://localhost/private-queue/import?chain=eth#v1.')).toBe(true)
    expect(await linkCodec.decodePrivateTxLink(link)).toEqual(recordToPayload(record))
    expect(getLinkField()).toHaveAttribute('readonly')
    expect(screen.getByText(PRIVACY_TEXT)).toBeInTheDocument()
    expect(screen.queryByText(LENGTH_WARNING)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeEnabled()
  })

  it('offers a collapsed explanation of how private links work', async () => {
    render(<ShareLinkDialog record={record} open onClose={jest.fn()} />)

    expect(await screen.findByRole('button', { name: 'How private links work' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })

  it('warns when the link is too long for messengers', async () => {
    jest.spyOn(linkCodec, 'encodePrivateTxLink').mockResolvedValue(`v1.${'a'.repeat(5_000)}`)

    render(<ShareLinkDialog record={record} open onClose={jest.fn()} />)

    expect(await screen.findByText(LENGTH_WARNING)).toBeInTheDocument()
    expect(getLinkField().value.length).toBeGreaterThan(5_000)
    expect(screen.getByText(PRIVACY_TEXT)).toBeInTheDocument()
  })

  it('does not show a link longer than the maximum link length', async () => {
    jest.spyOn(linkCodec, 'encodePrivateTxLink').mockResolvedValue(`v1.${'a'.repeat(MAX_PRIVATE_LINK_LENGTH)}`)

    render(<ShareLinkDialog record={record} open onClose={jest.fn()} />)

    expect(await screen.findByText(TOO_LARGE_ERROR)).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Share link' })).not.toBeInTheDocument()
    expect(screen.queryByText(LENGTH_WARNING)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Download .json' })).toBeEnabled()
  })

  it('disables both the link and the .json when the .json is over the import limit', async () => {
    jest.spyOn(linkCodec, 'payloadToJson').mockReturnValue('a'.repeat(MAX_PRIVATE_JSON_LENGTH + 1))

    render(<ShareLinkDialog record={record} open onClose={jest.fn()} />)

    expect(await screen.findByText(NOT_SHAREABLE_ERROR)).toBeInTheDocument()
    expect(screen.queryByText(TOO_LARGE_ERROR)).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Share link' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Download .json' })).toBeDisabled()
  })

  it('shows an error when the link cannot be encoded', async () => {
    jest.spyOn(linkCodec, 'encodePrivateTxLink').mockRejectedValue(new Error('Compression failed'))

    render(<ShareLinkDialog record={record} open onClose={jest.fn()} />)

    expect(await screen.findByText(ENCODE_ERROR)).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Share link' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeDisabled()
  })

  it('does not copy anything before the link is ready', () => {
    const writeText = jest.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    jest.spyOn(linkCodec, 'encodePrivateTxLink').mockReturnValue(new Promise(() => {}))

    render(<ShareLinkDialog record={record} open onClose={jest.fn()} />)

    const copyButton = screen.getByRole('button', { name: 'Copy link' })
    expect(copyButton).toBeDisabled()
    fireEvent.click(copyButton)
    fireEvent.click(copyButton.parentElement as HTMLElement)
    expect(writeText).not.toHaveBeenCalled()
  })

  it('copies the link once it is ready', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })

    render(<ShareLinkDialog record={record} open onClose={jest.fn()} />)

    await waitFor(() => expect(getLinkField().value).not.toBe(''))
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
    expect(writeText).toHaveBeenCalledWith(getLinkField().value)
  })

  it('downloads the payload as a .json file', async () => {
    const blobs: Blob[] = []
    const downloads: string[] = []
    const createObjectURL = jest.fn((blob: Blob) => {
      blobs.push(blob)
      return 'blob:private-tx'
    })
    const { createObjectURL: originalCreate, revokeObjectURL: originalRevoke } = URL
    Object.assign(URL, { createObjectURL, revokeObjectURL: jest.fn() })
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })

    try {
      render(<ShareLinkDialog record={record} open onClose={jest.fn()} />)
      fireEvent.click(screen.getByRole('button', { name: 'Download .json' }))
    } finally {
      Object.assign(URL, { createObjectURL: originalCreate, revokeObjectURL: originalRevoke })
    }

    expect(blobs).toHaveLength(1)
    expect(await blobs[0].text()).toBe(linkCodec.payloadToJson(recordToPayload(record)))
    expect(downloads).toEqual(['private-tx-7.json'])
  })

  it('closes from the done button', () => {
    const onClose = jest.fn()
    render(<ShareLinkDialog record={record} open onClose={onClose} />)

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('marks its content as hidden from session recordings', () => {
    render(<ShareLinkDialog record={record} open onClose={jest.fn()} />)

    expect(screen.getByTestId('share-link-dialog')).toHaveAttribute('data-dd-privacy', 'hidden')
  })
})
