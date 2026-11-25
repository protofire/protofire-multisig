import { createFeatureHandle } from '@/features/__core__'
import type { PrivateQueueContract } from './contract'

export const PrivateQueueFeature = createFeatureHandle<PrivateQueueContract>('private-queue')

export type { PrivateQueueContract } from './contract'
export { usePrivateQueueMode, usePrivateQueueModeFor } from './hooks/usePrivateQueueMode'
export { usePrivateTxs } from './hooks/usePrivateTxs'
export { usePrivateQueueEgressGuard } from './hooks/usePrivateQueueEgressGuard'
export { usePrivateRecommendedNonce } from './hooks/usePrivateRecommendedNonce'
export { PRIVATE_QUEUE_UNAVAILABLE } from './constants'
