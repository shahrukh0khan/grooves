/** Left side pane tabs (library slide-in). */

import { SESSION_ROOT } from '../util/session-browse';

export const SIDE_PANE_LIBRARY = 'library';
export const SIDE_PANE_FREESOUND = 'freesound';
export const SIDE_PANE_SESSION = 'session';
export const SIDE_PANE_CHAT = 'chat';

export const SIDE_PANE_TABS = [
  { id: SIDE_PANE_LIBRARY, label: 'Library' },
  { id: SIDE_PANE_FREESOUND, label: 'Search' },
  { id: SIDE_PANE_SESSION, label: 'Session' },
  { id: SIDE_PANE_CHAT, label: 'Chat' },
];

export const initialSidePane = () => ({
  tab: SIDE_PANE_LIBRARY,
  /** Browse path for Session tab (library-shaped tree). */
  sessionPath: [SESSION_ROOT],
  /** Active side-pane audition key (`kit/sample`, `fs:{id}`, …) or null. */
  previewKey: null,
  /** Chat composer draft (stub — send not wired yet). */
  chatDraft: '',
});

export const setChatDraft = (text) => (state) => ({
  ...state,
  ui: {
    ...state.ui,
    sidePane: {
      ...(state.ui?.sidePane ?? initialSidePane()),
      chatDraft: String(text ?? ''),
    },
  },
});

export const setSidePaneTab = (tab) => (state) => {
  const id = SIDE_PANE_TABS.some((t) => t.id === tab) ? tab : SIDE_PANE_LIBRARY;
  return {
    ...state,
    ui: {
      ...state.ui,
      sidePane: {
        ...(state.ui?.sidePane ?? initialSidePane()),
        tab: id,
      },
    },
  };
};

export const setSessionPath = (path) => (state) => ({
  ...state,
  ui: {
    ...state.ui,
    sidePane: {
      ...(state.ui?.sidePane ?? initialSidePane()),
      sessionPath: Array.isArray(path) && path.length ? path : [SESSION_ROOT],
    },
  },
});
