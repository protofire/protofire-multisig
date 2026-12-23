# Feature hints

Native in-app tips that point users to features they may not know about. No third-party service and
no tracking: all hint state lives in the browser's localStorage.

There are two kinds of hints (`surface`):

- **inline**: a card with a title, body, optional CTA, "Remind me later" and "Don't show again".
  It is shown in the transaction queue.
- **loading**: a title and body with no buttons. It is shown on a waiting screen (Safe creation,
  transaction execution) while the user waits.

## How it works

1. **Master flag.** `FEATURES.FEATURE_HINTS` on the chain config turns the whole system on for a
   chain. While it is off (or chain configs are loading), `useHint` returns nothing and the lazy
   `HintsFeature` components render `null`.
2. **Catalog.** `catalog/` holds every hint as plain data plus two pure rules (`isEligible`,
   `isSuppressed`). `catalog/index.ts` exports the `HINTS` registry.
3. **Context.** `useHintContext()` collects what the rules need: chain flags, Safe threshold and
   owners, proposers, connected signer, local address book size, recovery state (read from the
   app-wide recovery store), tx creations tracked locally, and the stored fatigue state.
4. **Selection.** `useHint(placement, overrides?)` runs `engine/selectHint.ts` over `HINTS`.
   `overrides` adds context only a slot knows (today: `executedTx`, see below); keep it memoised. For each hint in the
   placement it checks, in order: the hint's chain flag → `isEligible` → not `isSuppressed` → the
   fatigue rules. The eligible hint with the highest `priority` wins (ties keep catalog order).
5. **Rendering.** Slots in the app call `useHint` and render `InlineHint` or `LoadingTip`:
   - `QueueTxHint` (in `ExpandableTransactionItem`): at most one inline hint in the whole queue,
     only on the queue page and only while no tx flow (sign, confirm, review) is open.
   - `LoadingTipSlot`: on the Safe creation screen (`StatusStep`) and the tx execution screen
     (`SuccessScreen`). The execution screen passes `txId`, so tips can depend on the executed tx
     (see "Loading tips on the execution screen").

## Catalog

| Id                   | Surface | Placement                      | Priority | Chain flag  | Shows when                                                               |
| -------------------- | ------- | ------------------------------ | -------- | ----------- | ------------------------------------------------------------------------ |
| `proposers`          | inline  | `queue-tx-awaiting-signatures` | 20       | `PROPOSERS` | threshold ≥ 2, owners ≥ 3 and no proposers                               |
| `batching`           | inline  | `queue`                        | 10       | -           | the user created ≥ 2 txs within 10 min                                   |
| `address-book`       | inline  | `queue`                        | 5        | -           | the local address book of the chain is empty                             |
| `creation-tip`       | loading | `safe-creation-loading`        | 10       | -           | always (Safe creation waiting screen)                                    |
| `exec-backup-signer` | loading | `tx-execution-loading`         | 30       | -           | the Safe has 1 owner, and the executed tx does not change the signers    |
| `exec-recovery`      | loading | `tx-execution-loading`         | 28       | `RECOVERY`  | the executed tx changes the signers and the Safe has no recovery modules |
| `exec-address-book`  | loading | `tx-execution-loading`         | 25       | -           | the executed tx is an outgoing transfer to an address not in the book    |
| `exec-proposers`     | loading | `tx-execution-loading`         | 20       | `PROPOSERS` | same as `proposers`                                                      |
| `exec-batching`      | loading | `tx-execution-loading`         | 10       | -           | always (fallback), unless the executed tx is a batch                     |

### Loading tips on the execution screen

- **Executed tx.** `LoadingTipSlot` takes an optional `txId`. `hooks/useExecutedTxSignals` reads the
  tx details (the same RTK cache entry the execution screen's `useTxDetails` fills, subscribed without
  `refetchOnMountOrArgChange`, so no extra request) and the address
  book (`useAddressBook`), and `services/executedTxSignal.ts` maps them to
  `executedTx: { kind: 'transfer-out' | 'owners' | 'batch' | 'other'; recipientKnown: boolean }`.
  `owners` = a signer or threshold change, or a batch made only of those; `transfer-out` = an
  outgoing transfer (not a swap fulfilment); `batch` = any other `multiSend`. `executedTx` is
  `undefined` without a `txId` or while the details load, so tips that need it are suppressed until
  then.
- **Recovery.** `isRecoveryLoaded`, `isRecoveryUnavailable` (loading, failed, or the Delay Modifiers
  could not be found) and `recoveryModulesCount` come from the public `@/features/recovery` hooks.
  No new requests: the app-wide recovery loader fills that store.
- **Rotation.** Each loading tip counts its shows per Safe + chain (when it actually becomes visible).
  After `MAX_LOADING_TIP_SHOWS` (3) shows it is no longer eligible, so the next-highest tip takes its
  place. Once every eligible tip reached the cap, no tip shows. This applies to `creation-tip` too
  (counted per chain, as no Safe is open).
- **Lock.** Until the tip becomes visible (after the 1.5 s delay) the slot follows `useHint`, so a
  tx-aware tip can win once the tx details arrive. The tip on screen at that moment is locked for the
  life of the slot: recording its show or later context changes never swap it.

### Fatigue and timing rules

All numbers are in `constants.ts`. The rules are in `engine/fatigue.ts`.

| Rule                                                 | Inline | Loading |
| ---------------------------------------------------- | ------ | ------- |
| "Don't show again" → never again                     | yes    | yes     |
| CTA click → done, never again                        | yes    | -       |
| "Remind me later" → hidden for 14 days               | yes    | -       |
| No hints during the first 3 visits to a Safe         | yes    | yes     |
| At most 2 inline hints per session (page load)       | yes    | exempt  |
| 5-day cooldown after any inline hint                 | yes    | exempt  |
| At most 3 shows per tip in a Safe, then rotate       | -      | yes     |
| Show only if loading takes more than 1.5 s           | -      | yes     |
| Stay visible at least 4 s once shown                 | -      | yes     |
| Show only after the user acted (`hasUserActed` prop) | -      | yes     |

Hint state (dismissed / snoozed / done) is stored per signer + Safe + chain. Visits, tx creations and
loading tip show counts are stored per Safe + chain. Everything is in one localStorage key, `SAFE_v2__featureHints`, written
only through `services/hintStorage.ts`. The session counter is in memory and resets on reload.

## Adding a new hint

1. **Pick a placement.** Reuse a key from `HintPlacement` in `types.ts`, or add a new one (see
   "Adding a new placement" below).
2. **Add the id.** Extend `HintId` in `types.ts`:

   ```ts
   export type HintId = 'proposers' | 'batching' | /* … */ 'spending-limits'
   ```

3. **Create the hint** in `catalog/<name>.ts`. Keep the rules pure: use only the `HintContext` they
   receive (including `ctx.now`, never `Date.now()`). Export thresholds as constants so tests can
   use them.

   ```ts
   import { AppRoutes } from '@/config/routes'
   import { FEATURES } from '@safe-global/utils/utils/chains'
   import { HintPlacement, type Hint } from '../types'

   export const spendingLimitsHint: Hint = {
     id: 'spending-limits',
     surface: 'inline',
     placement: HintPlacement.QUEUE,
     priority: 15, // higher wins within a placement
     featureFlag: FEATURES.SPENDING_LIMIT, // omit if the feature is not chain-specific
     isEligible: ({ ownersCount }) => ownersCount >= 2,
     isSuppressed: () => false,
     title: 'Set a spending limit', // sentence case
     body: 'Let a signer send small amounts without collecting confirmations.',
     cta: { label: 'Add a spending limit', href: AppRoutes.settings.setup }, // optional
   }
   ```

   Notes:
   - `featureFlag`: the hint shows only on chains where that flag is enabled. Do not check flags
     inside `isEligible`; the engine does it.
   - `cta` is optional. `href` is a bare route; the current `safe` query param is added for you.
     Loading tips should not have a CTA (it would take the user away from the waiting screen).
   - If the rule needs data that is loading, suppress the hint until it has loaded (see
     `catalog/proposers.ts` and `exec-recovery` in `catalog/executionTips.ts`), so it never flashes.
   - If the rule needs data that is not in `HintContext` yet, add a field to `HintContext` in
     `types.ts` and fill it in `hooks/useHintContext.ts`. Keep the request skipped while hints are
     disabled.

4. **Register it** in `catalog/index.ts` by adding it to `HINTS`.
5. **Test it** in `catalog/index.test.ts`: the hint's shape (surface, placement, flag), an
   eligibility table with edge values, and the suppression cases. Update the "contains …" test that
   lists the catalog.
6. **Check it in the app** with the debug tools below. The debug panel lists every entry of `HINTS`
   automatically, with the result of each rule.

That's all for a hint in an existing placement: the slots, fatigue rules, storage and buttons work
without changes.

### Adding a new placement

1. Add a key to `HintPlacement` in `types.ts`.
2. Render a slot for it:
   - **Loading tip:** render `LoadingTipSlot` from `useLoadFeature(HintsFeature)` in the waiting screen.
     Pass `isLoading` and `hasUserActed` (`true` only when the wait follows a user action, not a page
     load), and `txId` when the wait is for a known tx. The 4 s minimum works only while the slot stays mounted. If the screen goes away when
     loading ends, use `onVisibleChange` to wait for the tip (see
     `components/new-safe/create/steps/StatusStep`).
   - **Inline hint:** add a small slot component inside the feature that calls `useHint(placement)`
     and renders `InlineHint` (see `components/QueueTxHint`). Export it through `contract.ts` and
     `feature.ts`, and load it in the host with `useLoadFeature(HintsFeature)`. `InlineHint` counts as
     shown when it mounts, so render it in one place only and never inside signing, confirm or review
     steps (hide it while `TxModalContext.txFlow` is set).
3. Add tests for the slot's conditions in the host component and in the feature.

## Testing and debugging

Unit tests: `yarn workspace @safe-global/web test src/features/hints`.
`hints.integration.test.tsx` runs the real engine, storage and components and follows the manual QA
checklist.

Dev tools (not available in production builds). In the sidebar debug block:

- **Force hints on**: enables hints without the config service flag
  (localStorage `SAFE_v2__featureHintsDevOverride` = `true`).
- **Hints debug** (localStorage `SAFE_v2__featureHintsDebug` = `true`):
  - Skips only the frequency rules: first visits, inline session limit, inline cooldown and the
    loading tip show cap.
  - Still respects the user's choices: dismissed, snoozed (until the snooze expires) and done hints
    stay hidden, so "Remind me later" and "Don't show again" work as in normal mode.
  - Records nothing that feeds the frequency rules: no inline show (session count,
    `lastInlineShownAt`) and no loading tip show count. Dismiss / snooze / done are still saved.
    Turning debug off therefore leaves the frequency state as it was before.
  - Shows a "Hints debug" button. It opens a panel with the hint context, a table of every hint with
    its rule results ("Fatigue OK" is what the real rules would decide, "Shown" is the hint that wins
    its placement in debug mode) and a "Reset hint state" button.

To see a hint without debug mode, remember the first-visits rule: reload the Safe at least 4 times,
or enable debug mode. Use "Reset hint state" to bring back dismissed, snoozed or done hints.

## Folder structure

```
hints/
├── catalog/          # Hint definitions and the HINTS registry
├── components/       # HintCard, InlineHint, LoadingTip, slots, HintsDebugPanel
├── engine/           # Pure selection, fatigue rules and debug helpers
├── hooks/            # useHint, useHintContext, flags, tracking hooks
├── services/         # hintStorage (localStorage), queueAnchors, executedTxSignal
├── constants.ts      # Fatigue and timing numbers
├── contract.ts       # Lazy-loaded components (HintsContract)
├── feature.ts        # Lazy-loaded implementation
├── index.ts          # Public API: HintsFeature, hooks, types
└── types.ts          # Hint, HintContext, HintPlacement, HintState
```
