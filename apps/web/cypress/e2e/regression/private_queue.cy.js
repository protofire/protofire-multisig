import * as constants from '../../support/constants'
import * as main from '../pages/main.page'
import * as pq from '../pages/private_queue.pages'
import * as ls from '../../support/localstorage_data.js'
import * as wallet from '../../support/utils/wallet.js'

let safe
let link

const transferAmount = '1.5'

function presetLinksModeSafe() {
  cy.then(() => {
    main.addToLocalStorage(constants.localStorageKeys.SAFE_v2__settings, ls.safeSettings.privateQueueRpc)
    main.addToLocalStorage(constants.localStorageKeys.SAFE_v2__privateQueue, ls.privateQueue.linksModeSafe)
    main.addToLocalStorage(constants.localStorageKeys.SAFE_v2__addedSafes, ls.privateQueue.trustedSafe)
  })
}

describe('Private queue headless mode tests', () => {
  before(() => {
    cy.fixture('private_queue/safe.json').then((data) => (safe = data))
    cy.fixture('private_queue/link.json').then((data) => (link = data))
  })

  it('Verify that no request carries private tx data', () => {
    const [owner1] = safe.owners
    pq.mockChainsConfig()
    pq.mockSafeRpc(safe)
    pq.mockSafeGatewayData(safe)
    const requests = pq.recordRequests()
    presetLinksModeSafe()

    cy.visit(constants.homeUrl + `${safe.shortName}:${safe.address}`)
    wallet.connectSigner(owner1.privateKey)
    pq.createTokenTransfer(safe.recipient, safe.token.symbol, transferAmount)
    pq.clickOnSignAndCreateLinkBtn()

    pq.getShareLink().then((shareLink) => {
      pq.getStoredPrivateTxs(safe).then((records) => {
        expect(records).to.have.length(1)
        const [record] = records
        expect(record.tx.to.toLowerCase()).to.eq(safe.token.address.toLowerCase())
        expect(record.tx.data).to.eq(pq.encodeTokenTransfer(safe.recipient, transferAmount, safe.token.decimals))

        const secrets = [
          record.tx.data,
          record.safeTxHash,
          safe.recipient,
          pq.amountWord(transferAmount, safe.token.decimals),
          pq.linkTokenSecret(pq.linkFragment(shareLink)),
        ]
        pq.sendRpcCanary(safe.customRpcUrl, safe.address, record.tx.data)
        pq.waitForQuietNetwork(requests)
        pq.verifyNoRequestCarries(requests, secrets, [safe.customRpcUrl])
        pq.verifyNoRequestToCarries(requests, safe.chainRpcUrl, secrets)
        pq.verifySomeRequestToCarries(requests, safe.customRpcUrl, secrets)
      })
    })
    pq.verifyNoPrivateEndpointRequests(requests)
    pq.verifySafeReadThrough(requests, safe.customRpcUrl, safe)
  })

  it('Verify that private queue works with our services blocked', () => {
    const [owner1, owner2] = safe.owners
    pq.blockAllOriginsExcept([Cypress.config('baseUrl'), safe.customRpcUrl, safe.chainRpcUrl])
    pq.mockChainsConfig()
    pq.mockSafeRpc(safe)
    const requests = pq.recordRequests()
    presetLinksModeSafe()

    pq.visitImportLink(link)
    pq.verifyDetailsPageOpened(link)
    pq.verifyTransactionHash(link.safeTxHash)
    pq.verifyTransactionStatus(pq.awaitingSignaturesStr)
    pq.verifyValidSignatureOf(owner1.address)

    wallet.connectSigner(owner2.privateKey)
    pq.clickOnSignBtn()

    pq.getShareLink().then((shareLink) => {
      expect(pq.linkFragment(shareLink)).not.to.eq(link.fragment)
    })
    pq.getStoredPrivateTxs(safe).then(([record]) => {
      expect(record.safeTxHash).to.eq(link.safeTxHash)
      expect(Object.keys(record.signatures)).to.have.members([
        owner1.address.toLowerCase(),
        owner2.address.toLowerCase(),
      ])
    })
    pq.verifySafeInfoRequestWasBlocked(safe)
    pq.verifySafeReadThrough(requests, safe.customRpcUrl, safe)
  })

  it('Verify that link fragment never reaches analytics or observability', () => {
    pq.mockChainsConfig()
    pq.mockSafeRpc(safe)
    const requests = pq.recordRequests()

    pq.visitImportLink(link)
    pq.verifyImportPageVisible()
    pq.verifyLocationHashIsEmpty()
    pq.clickOnTurnOnBtn()
    pq.verifyDetailsPageOpened(link)
    pq.verifyTransactionStatus(pq.awaitingSignaturesStr)
    pq.verifyLocationHashIsEmpty()

    const tokenSecret = pq.linkTokenSecret(link.fragment)
    pq.waitForQuietNetwork(requests)
    ;[tokenSecret, link.safeTxHash].forEach((secret) => {
      pq.verifyAnalyticsRequestsCarryNoSecretWhenConfigured(requests, secret)
      pq.verifyPageStateCarriesNo(secret)
    })
    pq.verifyNoRequestCarries(requests, [tokenSecret, link.safeTxHash])
  })
})
