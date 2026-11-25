let isActive = false

/** Set by the private queue egress guard while it wraps window.fetch */
export const setEgressGuardActive = (active: boolean): void => {
  isActive = active
}

export const isEgressGuardActive = (): boolean => isActive
