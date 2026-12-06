/** FreeSound search document (xAmplR-shaped). */

export const initialFreesound = () => ({
  list: [],
  index: null,
  status: 'idle', // idle | loading | error
  error: null,
  query: {
    pattern: '',
    page: 1,
    limit: 12,
    source: 'freesound',
  },
});

export const setFreesoundQueryPattern = (pattern) => (state) => ({
  ...state,
  freesound: {
    ...(state.freesound ?? initialFreesound()),
    query: {
      ...(state.freesound?.query ?? initialFreesound().query),
      pattern: String(pattern ?? ''),
    },
  },
});

export const setFreesoundLoading = () => (state) => ({
  ...state,
  freesound: {
    ...(state.freesound ?? initialFreesound()),
    status: 'loading',
    error: null,
  },
});

export const setFreesoundResults =
  ({ list, query, append = false }) =>
  (state) => {
    const prev = state.freesound ?? initialFreesound();
    const nextList = append ? [...(prev.list ?? []), ...(list ?? [])] : (list ?? []);
    return {
      ...state,
      freesound: {
        ...prev,
        list: nextList,
        query: { ...prev.query, ...(query ?? {}) },
        status: 'idle',
        error: null,
        index: null,
      },
    };
  };

export const setFreesoundError = (message) => (state) => ({
  ...state,
  freesound: {
    ...(state.freesound ?? initialFreesound()),
    status: 'error',
    error: message || 'Search failed',
  },
});

export const setFreesoundIndex = (index) => (state) => ({
  ...state,
  freesound: {
    ...(state.freesound ?? initialFreesound()),
    index,
  },
});
