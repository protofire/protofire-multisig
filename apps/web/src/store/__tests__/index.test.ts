import { _hydrationReducer, type RootState } from '@/store'
import { selectLinksModeSafeKeys } from '@/features/private-queue/store'

describe('store', () => {
  describe('hydrationReducer', () => {
    it('should return a merged state', () => {
      const persistedState = {
        str1: 'str1',
        obj1: {
          key1: true, // Persisted value
        },
        arr1: ['arr1', 'arr2'], // Persisted value
      }

      const initialState = {
        str1: 'str1',
        str2: 'str2', // New property
        obj1: {
          key1: 'key1',
          key2: 'key2', // New property
        },
        arr1: ['arr1'],
      }

      // @ts-expect-error demo state
      const mergedState = _hydrationReducer(initialState, {
        type: '@@HYDRATE',
        payload: persistedState,
      })

      expect(mergedState).toStrictEqual({
        str1: 'str1',
        str2: 'str2',
        obj1: {
          key1: true,
          key2: 'key2',
        },
        arr1: ['arr1', 'arr2'],
      })
    })

    it('should not replace the intial state', () => {
      const persistedState = {
        str1: 'str1',
        obj1: {
          key1: true, // Persisted value
        },
        arr1: ['arr1', 'arr2', 'arr3'], // Persisted value
      }

      const initialState = {
        str1: 'str1',
        str2: 'str2', // New property
        obj1: {
          key1: 'key1',
          key2: 'key2', // New property
        },
        arr1: ['arr1'],
      }

      // @ts-expect-error demo state
      const mergedState = _hydrationReducer(initialState, {
        type: '@@HYDRATE',
        payload: persistedState,
      })

      expect(mergedState).not.toStrictEqual({
        str1: 'str1',
        obj1: {
          key1: true,
        },
        arr1: ['arr1', 'arr2', 'arr3'],
      })
    })

    it('should not wipe the initial state if no localStorage entry is present', () => {
      const initialState = {
        str1: 'str1',
        str2: 'str2',
        obj1: {
          key1: 'key1',
          key2: 'key2',
        },
        arr1: ['arr1'],
      }

      // @ts-expect-error demo state
      const mergedState = _hydrationReducer(initialState, {
        type: '@@HYDRATE',
        // No localStorage entry
        payload: undefined,
      })

      expect(mergedState).not.toBeUndefined()

      expect(mergedState).toStrictEqual({
        str1: 'str1',
        str2: 'str2',
        obj1: {
          key1: 'key1',
          key2: 'key2',
        },
        arr1: ['arr1'],
      })
    })

    it('should return a new state, not mutating the initial or persisted state', () => {
      const persistedState = {
        str1: 'str1',
      }

      const initialState = {
        str1: 'str1',
        str2: 'str2',
      }

      // @ts-expect-error demo state
      const mergedState = _hydrationReducer(initialState, {
        type: '@@HYDRATE',
        payload: persistedState,
      })

      expect(mergedState).toStrictEqual({
        str1: 'str1',
        str2: 'str2',
      })

      // @ts-expect-error demo state
      expect(mergedState === initialState).toBeFalsy()
      // @ts-expect-error demo state
      expect(mergedState === persistedState).toBeFalsy()
    })
  })
})

describe('hydrationReducer private queue state', () => {
  it('sanitizes a corrupted persisted private queue state', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const initialState = _hydrationReducer(undefined, { type: '@@INIT' })

    const state = _hydrationReducer(initialState, {
      type: '@@HYDRATE',
      payload: { privateQueue: { modes: null, txs: null } } as unknown as Partial<RootState>,
    })

    expect(state.privateQueue).toEqual({ modes: {}, txs: {} })
    expect(selectLinksModeSafeKeys(state)).toEqual([])
    jest.restoreAllMocks()
  })

  it('sanitizes a persisted private queue slice that is null', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const initialState = _hydrationReducer(undefined, { type: '@@INIT' })

    const state = _hydrationReducer(initialState, {
      type: '@@HYDRATE',
      payload: { privateQueue: null } as unknown as Partial<RootState>,
    })

    expect(state.privateQueue).toEqual({ modes: {}, txs: {} })
    jest.restoreAllMocks()
  })
})
