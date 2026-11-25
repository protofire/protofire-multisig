const LOCAL_ID_BYTES = 16

export const createPrivateTxLocalId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(LOCAL_ID_BYTES)), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  )
